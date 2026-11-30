// Settings and data management.

import { state, save, replaceState, exportState, countMoves } from './store.js';
import { sfx, pieceSound, PIECE_SETS } from './sound.js';
import { syncConfigured, syncInfo, onSyncChange, sendCode, verifyCode, syncNow, signOut, canUseLink } from './sync.js';
import { lichessAuth, canRedirect, startLichessLogin, useLichessToken, disconnectLichess, onLichessChange, clearExplorerCache, RATINGS, SPEEDS } from './lichess.js';
import { installState, promptInstall, onInstallChange, isIOS } from './install.js';
import { themePref, setThemePref, onThemeChange } from './theme.js';
import { h, confirmDialog, toast, download, pickFiles } from './ui.js';

export function mountSettings(root, { go }) {
  const s = state.settings;
  const set = (key, value) => { s[key] = value; save(); };

  const number = (key, min, max) => h('input.input.num', {
    type: 'number', min, max, value: s[key],
    onchange: (e) => {
      const v = Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0)));
      e.target.value = v;
      set(key, v);
    },
  });

  const row = (title, hint, control) => h('div.set-row',
    h('div', h('div.set-title', title), hint && h('div.set-hint', hint)), control);

  const speed = h('select.input', { onchange: (e) => set('speed', e.target.value) },
    [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']].map(([v, label]) => {
      const o = h('option', { value: v }, label);
      o.selected = s.speed === v;
      return o;
    }));

  const sound = h('label.switch',
    h('input', { type: 'checkbox', checked: s.sound, onchange: (e) => { set('sound', e.target.checked); sfx.correct(); } }),
    h('span.switch-track'));

  // Piece sounds: picking a set plays a move and a capture with it.
  const pieces = h('select.input', {
    onchange: (e) => {
      set('pieceSounds', e.target.value);
      if (PIECE_SETS[e.target.value]) {
        pieceSound('move');
        setTimeout(() => pieceSound('capture'), 420);
      }
    },
  }, [['off', 'Off'], ...Object.entries(PIECE_SETS).map(([k, v]) => [k, v.label])].map(([v, label]) => {
    const o = h('option', { value: v }, label);
    o.selected = (s.pieceSounds || 'off') === v;
    return o;
  }));

  const volume = h('input.range', {
    type: 'range', min: 0, max: 1, step: 0.05, value: s.volume,
    oninput: (e) => set('volume', Number(e.target.value)),
    onchange: () => sfx.correct(),
  });

  async function importBackup() {
    const [file] = await pickFiles('.json');
    if (!file) return;
    let data;
    try { data = JSON.parse(file.text); } catch { data = null; }
    if (!data || !data.trees) return toast('That file is not a trainer backup', 'bad');
    const ok = await confirmDialog('Restore backup',
      'This replaces your current repertoire, progress and settings with the contents of the backup.', { ok: 'Restore' });
    if (!ok) return;
    replaceState(data);
    toast('Backup restored', 'ok');
    root.replaceChildren();
    mountSettings(root);
  }

  async function resetProgress() {
    const ok = await confirmDialog('Reset progress',
      `All review history is cleared and every move becomes new again${syncInfo().user ? ', on every synced device' : ''}. Your repertoire itself is kept.`, { ok: 'Reset', danger: true });
    if (!ok) return;
    state.srs = {};
    state.daily = { day: 0, newCount: 0, extra: 0 };
    save();
    toast('Progress reset', 'ok');
  }

  async function eraseAll() {
    const ok = await confirmDialog('Erase everything',
      `Both repertoires and all progress are deleted${syncInfo().user ? ' on every synced device' : ''}. This cannot be undone — export a backup first if unsure.`, { ok: 'Erase', danger: true });
    if (!ok) return;
    replaceState({ settings: state.settings });
    toast('Everything erased', 'ok');
  }

  // ---------- sync ----------

  const syncCard = h('div.card');
  let email = '';
  let codeSent = false;
  let working = false;

  function drawSync() {
    const info = syncInfo();
    const rows = [h('div.card-title', 'Sync')];
    if (!syncConfigured) {
      rows.push(row('Not set up', 'This copy of the app was built without a sync server, so everything stays on this device.', null));
    } else if (!info.user) {
      const send = async () => {
        if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter your email address', 'bad');
        working = true; drawSync();
        try { await sendCode(email); codeSent = true; toast('Email sent', 'ok'); }
        catch (e) {
          const msg = e.message || '';
          if (/signups? not allowed|user not found/i.test(msg)) toast('This sync server is private: only accounts its owner added can sign in. See the README to set up your own.', 'bad');
          else if (/rate limit/i.test(msg)) toast('Too many sign-in emails were sent recently; try again in about an hour.', 'bad');
          else toast(`Could not send the email: ${msg}`, 'bad');
        }
        working = false; drawSync();
      };
      const back = () => { codeSent = false; drawSync(); };
      if (!codeSent) {
        const input = h('input.input', { type: 'email', placeholder: 'you@example.com', value: email, autocomplete: 'email', oninput: (e) => { email = e.target.value.trim(); } });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
        rows.push(row('Sign in', 'Sync your repertoire and progress between devices. A sign-in email is sent to you. This copy syncs through a private server: only accounts added there can sign in. Everything else works without an account.',
          h('div.sync-form', input, h('button.btn.small.primary', { onclick: send, disabled: working }, 'Send email'))));
      } else if (canUseLink()) {
        // The email has a link that brings you back here signed in; nothing to type.
        rows.push(row('Check your email',
          `Sent to ${email}. Open the link in it on this device, and the app opens signed in. It can take a minute to arrive; check spam too.`,
          h('div.btn-row',
            h('button.btn.small', { onclick: send, disabled: working }, 'Send again'),
            h('button.btn.small.ghost', { onclick: back }, 'Change email'))));
      } else {
        // The downloaded file cannot receive the link, so it signs in with a code.
        const input = h('input.input.code', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '123456', maxlength: 10 });
        const verify = async () => {
          const code = input.value.replace(/\D/g, '');
          if (code.length < 6) return toast('Enter the code from the email', 'bad');
          working = true; drawSync();
          try { await verifyCode(email, code); codeSent = false; toast('Signed in', 'ok'); }
          catch (e) { toast(`Sign-in failed: ${e.message}`, 'bad'); }
          working = false; drawSync();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
        rows.push(row('Check your email',
          `Sent to ${email}. This downloaded copy can only sign in with a code from the email. If the email has only a link, sign in on the website instead; this copy keeps working without sync.`,
          h('div.sync-form', input,
            h('button.btn.small.primary', { onclick: verify, disabled: working }, 'Sign in'),
            h('button.btn.small.ghost', { onclick: back }, 'Back'))));
        setTimeout(() => input.focus(), 0);
      }
    } else {
      const when = info.lastSynced ? new Date(info.lastSynced).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'never';
      const line = { idle: `Last synced ${when}`, syncing: 'Syncing…', offline: `Offline, last synced ${when}`, error: `Sync failed: ${info.error}` }[info.status] || '';
      rows.push(
        row(`Signed in as ${info.user}`, line,
          h('div.btn-row',
            h('button.btn.small', { onclick: () => syncNow(), disabled: info.status === 'syncing' }, 'Sync now'),
            h('button.btn.small.ghost', {
              onclick: async () => {
                const ok = await confirmDialog('Sign out', 'Your data stays on this device. It stops syncing until you sign in again.', { ok: 'Sign out' });
                if (ok) await signOut();
              },
            }, 'Sign out'))),
      );
    }
    syncCard.replaceChildren(...rows);
  }
  drawSync();
  const offSync = onSyncChange(drawSync);

  // ---------- game database (Lichess) ----------

  const dbCard = h('div.card');
  let pasting = false;
  let tokenText = '';

  const chips = (key, values, label) => h('div.chips', values.map((v) => {
    const on = (s[key] || []).includes(v);
    return h(`button.chip${on ? '.on' : ''}`, {
      'aria-pressed': on ? 'true' : 'false',
      onclick: () => {
        const cur = s[key] || [];
        const next = on ? cur.filter((x) => x !== v) : [...cur, v].sort((a, b) => values.indexOf(a) - values.indexOf(b));
        if (!next.length) return toast('Keep at least one selected', 'bad');
        set(key, next);
        drawDb();
      },
    }, label(v));
  }));

  function drawDb() {
    const auth = lichessAuth();
    const rows = [h('div.card-title', 'Game database')];

    if (auth) {
      rows.push(row(`Connected to Lichess as ${auth.user}`,
        `Explore shows how often each move is played. ${auth.via === 'pasted' ? 'Uses the token you pasted; it' : 'The connection'} is kept on this device only.`,
        h('button.btn.small.ghost', {
          onclick: async () => { await disconnectLichess(); toast('Disconnected from Lichess'); },
        }, 'Disconnect')));
    } else {
      rows.push(row('Lichess',
        'Connect a free Lichess account to see in Explore how often each move is played. Lichess only gives this data to signed-in users. The connection is kept on this device only.',
        h('div.btn-row',
          canRedirect() ? h('button.btn.small.primary', {
            onclick: () => startLichessLogin().catch((e) => toast(`Could not start: ${e.message}`, 'bad')),
          }, 'Connect Lichess') : null,
          canRedirect() ? h('button.btn.small.ghost', { onclick: () => { pasting = !pasting; drawDb(); } }, 'Paste a token') : null)));
      if (pasting || !canRedirect()) {
        const input = h('input.input', {
          type: 'password', placeholder: 'lip_…', autocomplete: 'off', value: tokenText,
          oninput: (e) => { tokenText = e.target.value; },
        });
        const saveToken = async () => {
          try {
            const user = await useLichessToken(tokenText);
            tokenText = '';
            pasting = false;
            toast(`Connected to Lichess as ${user}`, 'ok');
          } catch (e) { toast(e.message, 'bad'); }
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveToken(); });
        rows.push(row('Personal token',
          h('span', 'Create one on ',
            h('a', { href: 'https://lichess.org/account/oauth/token/create?description=Chess+Openings+Trainer', target: '_blank', rel: 'noopener' }, 'lichess.org'),
            ' without ticking any permissions, then paste it here.'),
          h('div.sync-form', input, h('button.btn.small.primary', { onclick: saveToken }, 'Save'))));
      }
    }

    const masters = s.explorerDb === 'masters';
    rows.push(row('Games from', masters ? 'Over-the-board games between masters (2200+).' : 'Games played on Lichess, filtered below.',
      h('div.seg', [['lichess', 'Lichess players'], ['masters', 'Masters']].map(([v, label]) =>
        h(`button.seg-btn${(s.explorerDb || 'lichess') === v ? '.on' : ''}`, { onclick: () => { set('explorerDb', v); drawDb(); } }, label)))));
    if (!masters) {
      rows.push(h('div.set-row.col',
        h('div', h('div.set-title', 'Ratings'), h('div.set-hint', 'Pick the levels you usually play against.')),
        chips('ratings', RATINGS, (r) => (r === 0 ? 'Under 1000' : r === 2500 ? '2500+' : String(r)))));
      rows.push(h('div.set-row.col',
        h('div', h('div.set-title', 'Time controls')),
        chips('speeds', SPEEDS, (v) => v[0].toUpperCase() + v.slice(1))));
    }
    rows.push(row('Common replies', 'In Gaps, an opponent reply counts as common when it is played in at least this share of games.',
      h('div.num-pct', number('gapShare', 1, 50), '%')));
    rows.push(row('Lines to check', 'Gaps skips lines you reach in less than this share of your games. Lower finds more but needs more lookups.',
      h('div.num-pct', number('gapReach', 1, 20), '%')));
    rows.push(row('Saved answers', 'Lichess answers are kept on this device for 30 days, so positions you have seen open instantly and work offline.',
      h('button.btn.small.ghost', { onclick: async () => { await clearExplorerCache(); toast('Saved answers cleared', 'ok'); } }, 'Clear')));
    dbCard.replaceChildren(...rows);
  }
  drawDb();
  const offLichess = onLichessChange(drawDb);

  // ---------- your games ----------

  const text = (key, placeholder) => h('input.input.name', {
    type: 'text', placeholder, value: s[key] || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    onchange: (e) => set(key, e.target.value.trim()),
  });
  const gamesCard = h('div.card',
    h('div.card-title', 'Your games'),
    row('Lichess username', 'Your recent games there are compared with your repertoire.', text('lichessUser', 'username')),
    row('Chess.com username', 'If Chess.com does not answer, download your games as a PGN file there and read it in Your games.', text('chesscomUser', 'username')),
    row('Games to check', 'How many recent games per site.', number('gamesToCheck', 10, 300)),
    row('Your games', 'Where you left your preparation, and what opponents played that you have no answer for.',
      h('button.btn.small', { onclick: () => go('games') }, 'Open')),
  );

  const stamp = new Date().toISOString().slice(0, 10);
  const moves = countMoves(state.trees.white) + countMoves(state.trees.black);

  // ---------- appearance ----------

  const appearanceCard = h('div.card');
  function drawAppearance() {
    const pref = themePref();
    appearanceCard.replaceChildren(
      h('div.card-title', 'Appearance'),
      row('Theme', 'Paper by day, ink by night. Auto follows this device’s setting; the sun and moon button at the top switches too.',
        h('div.seg', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, label]) =>
          h(`button.seg-btn${pref === v ? '.on' : ''}`, { 'aria-pressed': pref === v ? 'true' : 'false', onclick: () => setThemePref(v) }, label)))),
    );
  }
  drawAppearance();
  const offTheme = onThemeChange(drawAppearance);

  // ---------- install as an app ----------

  const appCard = h('div.card');
  function drawApp() {
    const st = installState();
    const android = /Android/i.test(navigator.userAgent);
    const steps = isIOS()
      ? 'In Safari, tap the Share button, then Add to Home Screen.'
      : android
        ? 'In Chrome, tap the ⋮ menu at the top right, then Add to home screen, then Install.'
        : 'In Chrome or Edge, click the install icon at the right end of the address bar, or open the browser menu and look for Install.';
    const body = st === 'installed'
      ? row('Installed', 'You are using the installed app. It opens full screen and works offline.', null)
      : st === 'available'
        ? row('Install as an app', 'Puts it on your home screen or apps list. It opens full screen, like any other app, and works offline.',
          h('button.btn.small.primary', {
            onclick: async () => { if (await promptInstall()) toast('Installed', 'ok'); drawApp(); },
          }, 'Install'))
        : st === 'file'
          ? row('Install as an app', h('span', 'This downloaded copy cannot be installed. Open ',
            h('a', { href: 'https://lucastyph.github.io/ChessOpeningsTrainerV2/', target: '_blank', rel: 'noopener' }, 'the website'),
            ' to install the app.'), null)
          : row('Install as an app', `Puts it on your home screen or apps list, opening full screen and working offline. ${steps} If that option is missing, the app may already be installed.`, null);
    appCard.replaceChildren(h('div.card-title', 'App'), body);
  }
  drawApp();
  const offInstall = onInstallChange(drawApp);

  root.append(h('div.settings',
    h('h2', 'Settings'),
    appearanceCard,
    h('div.card',
      h('div.card-title', 'Training'),
      row('New moves per day', 'How many unseen moves are introduced each day.', number('newPerDay', 0, 200)),
      row('Correct answers to learn a move', 'A new move must be played right this many times before it is scheduled for tomorrow.', number('learnReps', 1, 5)),
      row('Auto-play speed', 'How quickly the line is played out before your move.', speed),
    ),
    h('div.card',
      h('div.card-title', 'Sound'),
      row('Sound effects', 'Turns all sounds on or off.', sound),
      row('Piece sounds', 'Played for each move on the board. Sounds from Lichess.', pieces),
      row('Volume', null, volume),
    ),
    syncCard,
    dbCard,
    gamesCard,
    h('div.card',
      h('div.card-title', 'Data'),
      row('Backup', `Everything (${moves} moves, progress, settings) is kept in this browser${syncInfo().user ? ' and synced to your account' : ''}. A backup file is a copy you control.`,
        h('div.btn-row',
          h('button.btn.small', { onclick: () => download(`chess-trainer-backup-${stamp}.json`, exportState(), 'application/json') }, 'Export backup'),
          h('button.btn.small', { onclick: importBackup }, 'Restore…'))),
      row('Reset progress', 'Keep the repertoire, forget the review history.',
        h('button.btn.small.danger-ghost', { onclick: resetProgress }, 'Reset')),
      row('Erase everything', 'Delete repertoires and progress.',
        h('button.btn.small.danger-ghost', { onclick: eraseAll }, 'Erase')),
    ),
    appCard,
  ));

  return () => { offSync(); offLichess(); offInstall(); offTheme(); };
}
