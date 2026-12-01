import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import './style.css';

import { h, toast } from './ui.js';
import { save, isBusy } from './store.js';
import { mountTrain } from './views/train.js';
import { mountRepertoire } from './views/repertoire.js';
import { mountSettings } from './views/settings.js';
import { mountGames } from './views/games.js';
import { mountStats } from './views/stats.js';
import { syncConfigured, initSync, syncInfo, onSyncChange } from './sync.js';
import { finishLichessLogin, lichessAuth } from './lichess.js';
import './install.js'; // listens for the browser's "can be installed" event from the start
import { applyTheme, toggleTheme, resolvedTheme, onThemeChange } from './theme.js';

applyTheme(); // before anything is drawn, so there is no flash of the other theme

const VIEWS = {
  train: { label: 'Train', mount: mountTrain },
  repertoire: { label: 'Repertoire', mount: mountRepertoire },
  stats: { label: 'Stats', mount: mountStats },
  settings: { label: 'Settings', mount: mountSettings },
  games: { label: 'Your games', mount: mountGames, under: 'train' }, // opened from Train, not in the bar
};

const main = h('main');
const nav = h('nav');
const syncDot = h('button.sync-dot', { onclick: () => go('settings'), hidden: !syncConfigured });
const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z"/></svg>';
const themeBtn = h('button.icon-btn', { type: 'button', onclick: () => toggleTheme() });
function drawThemeBtn() {
  const dark = resolvedTheme() === 'dark';
  themeBtn.innerHTML = dark ? SUN : MOON; // fixed icons from this file, no user text
  themeBtn.title = dark ? 'Switch to light' : 'Switch to dark';
  themeBtn.setAttribute('aria-label', themeBtn.title);
}
let cleanup = null;
let active = null;

/**
 * Show a screen. `params` is passed to it, e.g. the position to open:
 * go('repertoire', { color, sans, san, type }).
 */
function go(name, params = null) {
  if (cleanup) cleanup();
  active = name;
  main.replaceChildren();
  main.scrollTop = 0;
  const current = VIEWS[name].under || name;
  nav.replaceChildren(...Object.entries(VIEWS).filter(([, v]) => !v.under).map(([key, v]) =>
    h(`button.nav-btn${key === current ? '.on' : ''}`, { onclick: () => go(key) }, v.label)));
  cleanup = VIEWS[name].mount(main, { go, params });
}

function drawSyncDot() {
  const { status, user, error } = syncInfo();
  syncDot.className = `sync-dot ${status}`;
  syncDot.title = {
    signedout: 'Not syncing: sign in under Settings',
    idle: `Synced (${user})`,
    syncing: 'Syncing…',
    offline: 'Offline: changes will sync later',
    error: `Sync failed: ${error}`,
  }[status] || '';
  syncDot.setAttribute('aria-label', syncDot.title);
}

document.body.append(
  h('header',
    h('div.brand', h('span.brand-name', 'Openings Trainer'), h('span.brand-tag', 'REPERTOIRE · SPACED REPETITION')),
    h('div.head-right', nav, syncDot, themeBtn),
  ),
  main,
);

// Coming back from approving the Lichess connection: finish it, on the Settings screen.
const fromLichess = /[?&](code|error)=/.test(location.search);
go(fromLichess ? 'settings' : 'train');
finishLichessLogin().then((result) => {
  if (result === 'connected') toast(`Connected to Lichess as ${lichessAuth().user}`, 'ok');
  else if (result === 'denied') toast('Lichess connection was cancelled');
  else if (result === 'failed') toast('Could not connect to Lichess; try again', 'bad');
});

if (!save()) toast('This browser is blocking storage — progress will not be kept after you close the page', 'bad');

drawSyncDot();
onSyncChange(drawSyncDot);
drawThemeBtn();
onThemeChange(() => {
  drawThemeBtn();
  // The Stats charts take their colours from the theme when drawn.
  if (active === 'stats') go('stats');
});
initSync(() => {
  // Data from another device arrived: redraw the current screen with it.
  if (!isBusy()) go(active);
  toast('Synced changes from another device');
}, null, {
  // Opened from the sign-in email's link.
  onLink: (result) => {
    if (result === 'signed-in') toast(`Signed in as ${syncInfo().user}; syncing`, 'ok');
    else { toast(`Sign-in failed: ${result}. Send a new email from Settings.`, 'bad'); go('settings'); }
  },
});

const secure = location.protocol === 'https:' || location.hostname === 'localhost';
if ('serviceWorker' in navigator && secure && document.querySelector('link[rel=manifest]')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
