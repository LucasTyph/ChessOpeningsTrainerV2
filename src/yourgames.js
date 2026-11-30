// "Your games": how your recent games went against your repertoire.

import { Chess } from 'chess.js';
import { state, save, today, getTreeVersion, touchTrees } from './store.js';
import { getDeck, introduce } from './srs.js';
import { nameForLine, splitName } from './openings.js';
import { lichessAuth } from './lichess.js';
import { loadGames, saveGames, allGames, refreshGames, parsePgnGames, analyzeGames } from './games.js';
import { openInRepertoire } from './repertoire.js';
import { createBoard } from './board.js';
import { h, toast, pickFiles, formatLine } from './ui.js';

const moveLabel = (san, ply) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'} ${san}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const SITE = { lichess: 'Lichess', chesscom: 'Chess.com', file: 'PGN file' };

let rememberedTab = 'forgot';

function ago(ms) {
  if (!ms) return 'never';
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ms).toLocaleDateString();
}

export function mountGames(root, { go }) {
  const boardEl = h('div.board');
  const panel = h('div.panel.games');
  root.append(h('div.layout', h('div.board-wrap', boardEl), panel));
  const board = createBoard(boardEl, { onUserMove: () => showSelected() });

  let tab = rememberedTab;
  let selected = null; // the list entry shown on the board
  let checking = false;
  let errors = [];
  let editing = false;
  let report = null;
  let reportKey = '';

  const s = () => state.settings;
  const hasNames = () => Boolean((s().lichessUser || '').trim() || (s().chesscomUser || '').trim() || loadGames().file.games.length);

  function getReport() {
    const data = loadGames();
    const key = `${getTreeVersion()}|${data.checkedAt}|${data.file.games.length}|${allGames(data).length}`;
    if (key !== reportKey) {
      report = analyzeGames(allGames(data), state.trees);
      reportKey = key;
    }
    return report;
  }

  async function check() {
    if (checking) return;
    checking = true;
    errors = [];
    render();
    const res = await refreshGames(s());
    checking = false;
    errors = res.errors;
    reportKey = '';
    if (!res.errors.length) toast(res.added ? `${plural(res.added, 'new game')} checked` : 'No new games since the last check', 'ok');
    render();
  }

  async function importFile() {
    const files = await pickFiles('.pgn,.txt', true);
    if (!files.length) return;
    const names = [s().lichessUser, s().chesscomUser, lichessAuth()?.user].filter(Boolean);
    if (!names.length) return toast('Enter your username first, so your games can be told apart from your opponents\'', 'bad');
    const { games, skipped } = parsePgnGames(files.map((f) => f.text).join('\n\n'), names);
    if (!games.length) return toast(`No games by ${names.join(' or ')} found in that file`, 'bad');
    const data = loadGames();
    data.file = { name: files.map((f) => f.name).join(', '), games: games.slice(0, 500) };
    saveGames(data);
    reportKey = '';
    toast(`${plural(games.length, 'game')} read${skipped ? `, ${skipped} skipped (not yours, or not standard chess)` : ''}`, 'ok');
    render();
  }

  function clearFile() {
    const data = loadGames();
    data.file = { name: '', games: [] };
    saveGames(data);
    reportKey = '';
    render();
  }

  // ---------- actions ----------

  const nodeAt = (color, sans) => {
    let node = state.trees[color];
    for (const san of sans) {
      node = node.children.find((c) => c.san === san);
      if (!node) return null;
    }
    return node;
  };

  /** Put the prepared move(s) at this position into today's training. */
  function reviewNow(items) {
    const deck = getDeck();
    let n = 0;
    for (const item of items) {
      const node = nodeAt(item.color, item.sans);
      if (!node) continue;
      for (const child of node.children) {
        const key = deck.keyOf.get(child);
        if (!key) continue;
        if (state.srs[key]) state.srs[key].due = today();
        else {
          const card = deck.cards.find((c) => c.key === key);
          if (card) introduce(card);
        }
        n++;
      }
    }
    save();
    toast(n ? `${plural(n, 'move')} added to today's training` : 'Nothing to review here any more', n ? 'ok' : 'bad');
  }

  function addPlayed(item) {
    const node = nodeAt(item.color, [...item.sans, item.san]);
    if (!node) return toast('That position is no longer in your repertoire', 'bad');
    if (!node.children.some((c) => c.san === item.played)) node.children.push({ san: item.played, children: [] });
    touchTrees();
    save();
    reportKey = '';
    selected = null;
    render();
    toast(`Added ${moveLabel(item.played, item.sans.length + 1)} to your repertoire`, 'ok');
  }

  // ---------- board ----------

  function showSelected() {
    const chess = new Chess();
    if (!selected) {
      board.show(chess, { orientation: 'white', movable: false });
      board.arrows([]);
      return;
    }
    const { item, kind } = selected;
    let last = null;
    for (const san of item.sans) { try { last = chess.move(san); } catch { break; } }
    board.show(chess, { orientation: item.color, movable: false, lastMove: last ? [last.from, last.to] : null });
    const arrow = (san, brush) => {
      try { const m = chess.move(san); chess.undo(); return { from: m.from, to: m.to, brush }; } catch { return null; }
    };
    const arrows = kind === 'forgot'
      ? [...item.prepared.map((san) => arrow(san, 'green')), arrow(item.played, 'red')]
      : kind === 'surprises'
        ? [arrow(item.san, 'yellow')]
        : [arrow(item.san, 'yellow')];
    board.arrows(arrows.filter(Boolean));
  }

  // ---------- rendering ----------

  function setupForm() {
    const lichessName = h('input.input', { type: 'text', placeholder: 'Lichess username', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: s().lichessUser || lichessAuth()?.user || '' });
    const chesscomName = h('input.input', { type: 'text', placeholder: 'Chess.com username', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: s().chesscomUser || '' });
    const submit = () => {
      s().lichessUser = lichessName.value.trim();
      s().chesscomUser = chesscomName.value.trim();
      save();
      editing = false;
      if (s().lichessUser || s().chesscomUser) check(); else render();
    };
    for (const input of [lichessName, chesscomName]) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    return h('div.games-setup',
      h('p.muted', 'Enter the usernames you play under. Your recent games are compared with your repertoire to show where you left your preparation and what opponents played that you have no answer for.'),
      h('label.field', h('span', 'Lichess'), lichessName),
      h('label.field', h('span', 'Chess.com'), chesscomName),
      h('div.btn-row',
        h('button.btn.primary', { onclick: submit }, 'Check my games'),
        editing ? h('button.btn.ghost', { onclick: () => { editing = false; render(); } }, 'Cancel') : null));
  }

  function itemEl(kind, item) {
    const ply = item.sans.length;
    const count = plural(item.games.length, 'game');
    const where = ply ? `after ${formatLine(item.sans)}` : 'at the start';
    const name = kind === 'surprises' ? nameForLine([...item.sans, item.san]) : null;
    const top = kind === 'forgot'
      ? [h('span.gap-move.bad-text', moveLabel(item.played, ply)), h('span.gap-name', `instead of ${item.prepared.join(' or ')}`)]
      : kind === 'surprises'
        ? [h('span.gap-move', moveLabel(item.san, ply)), name ? h('span.gap-name', splitName(name).title) : h('span.gap-name')]
        : [h('span.gap-move', moveLabel(item.san, ply)), h('span.gap-name', `you played ${item.played}`)];
    const on = selected && selected.item === item;
    const el = h(`button.gap${on ? '.on' : ''}`, {
      onclick: () => { selected = on ? null : { kind, item }; render(); },
    }, h('div.gap-top', ...top, h('span.gap-weight', count)), h('div.gap-line', where));
    return el;
  }

  function actionsFor(kind, item) {
    const lastGame = item.games[0];
    const link = lastGame && lastGame.url
      ? h('a.game-link', { href: lastGame.url, target: '_blank', rel: 'noopener' },
        `Latest: vs ${lastGame.opponent}${lastGame.date ? `, ${new Date(lastGame.date).toLocaleDateString()}` : ''}`)
      : lastGame ? h('span.muted', `Latest: vs ${lastGame.opponent}`) : null;
    const buttons = kind === 'forgot'
      ? [h('button.btn.small.primary', { onclick: () => reviewNow([item]) }, 'Review now'),
        h('button.btn.small.ghost', { onclick: () => openInRepertoire({ color: item.color, sans: item.sans, san: null }, go) }, 'Open in repertoire')]
      : kind === 'surprises'
        ? [h('button.btn.small.primary', { onclick: () => openInRepertoire({ color: item.color, sans: item.sans, san: item.san, type: 'missing' }, go) }, 'Add an answer')]
        : [h('button.btn.small.primary', { onclick: () => addPlayed(item) }, `Add ${item.played}`),
          h('button.btn.small.ghost', { onclick: () => openInRepertoire({ color: item.color, sans: item.sans, san: item.san, type: 'unanswered' }, go) }, 'Open in repertoire')];
    return h('div.games-actions', h('div.btn-row', ...buttons), link);
  }

  function render() {
    const data = loadGames();
    const parts = [h('div.eyebrow', 'Your games'), h('h2', 'How your preparation held up')];

    if (!hasNames() || editing) {
      parts.push(setupForm());
      panel.replaceChildren(...parts);
      selected = null;
      showSelected();
      return;
    }

    const sources = [
      data.lichess.user && `Lichess ${data.lichess.user} (${data.lichess.games.length})`,
      data.chesscom.user && `Chess.com ${data.chesscom.user} (${data.chesscom.games.length})`,
      data.file.games.length && `file (${data.file.games.length})`,
    ].filter(Boolean).join(' · ');
    parts.push(h('div.games-status',
      h('span', checking ? 'Checking your games…' : `${sources || 'No games yet'} · checked ${ago(data.checkedAt)}`),
      h('div.btn-row',
        h('button.btn.small', { onclick: check, disabled: checking || !(s().lichessUser || s().chesscomUser) }, 'Check now'),
        h('button.btn.small.ghost', { onclick: () => { editing = true; render(); } }, 'Usernames'),
        h('button.btn.small.ghost', { onclick: importFile, title: 'Read games from a PGN file, e.g. downloaded from chess.com' }, 'PGN file'),
        data.file.games.length ? h('button.btn.small.ghost', { onclick: clearFile, title: `Forget ${data.file.name}` }, 'Forget file') : null)));
    for (const e of errors) parts.push(h('div.warn-text.games-error', `${SITE[e.site]}: ${e.message}`));

    const r = getReport();
    if (!r.games) {
      parts.push(h('p.muted', checking ? '' : 'No games found yet. Press Check now, or read a PGN file.'));
      panel.replaceChildren(...parts);
      selected = null;
      showSelected();
      return;
    }

    const keptPct = r.inRepertoire ? Math.round((r.kept / r.inRepertoire) * 100) : 0;
    parts.push(h('div.stats',
      h('div.stat', h('div.stat-n', r.inRepertoire), h('div.stat-l', 'Games checked')),
      h(`div.stat${keptPct >= 80 ? '.review' : keptPct >= 50 ? '.learn' : ''}`, h('div.stat-n', `${keptPct}%`), h('div.stat-l', 'Kept to prep')),
      h('div.stat', h('div.stat-n', r.depth.toFixed(1)), h('div.stat-l', 'Moves from prep'))));

    const lists = { forgot: r.forgot, surprises: r.surprises, unanswered: r.unanswered };
    const labels = { forgot: 'Forgot', surprises: 'Surprises', unanswered: 'No answer' };
    parts.push(h('div.rep-tabs', Object.keys(lists).map((k) =>
      h(`button.tab${tab === k ? '.on' : ''}`, { onclick: () => { tab = rememberedTab = k; selected = null; render(); } },
        `${labels[k]} ${lists[k].length}`))));

    const items = lists[tab];
    if (selected && !items.includes(selected.item)) selected = null;
    const box = h('div.tree.gaps');
    if (!items.length) {
      box.append(h('div.tree-empty', h('strong', {
        forgot: 'You never left your preparation',
        surprises: 'No surprises',
        unanswered: 'Nothing here',
      }[tab]), h('span', {
        forgot: 'In every checked game you played your prepared moves for as long as the repertoire went.',
        surprises: 'Opponents only played moves that are in your repertoire.',
        unanswered: 'Every opponent move in your repertoire that came up has an answer.',
      }[tab])));
    }
    for (const item of items.slice(0, 100)) {
      box.append(itemEl(tab, item));
      if (selected && selected.item === item) box.append(actionsFor(tab, item));
    }
    parts.push(box);
    if (tab === 'forgot' && items.length > 1) {
      parts.push(h('button.btn.small', { onclick: () => reviewNow(items) }, 'Review all of these today'));
    }
    parts.push(h('div.footnote', {
      forgot: 'Where you played something other than your prepared move. Green arrows: your preparation; red: what you played.',
      surprises: 'Opponent moves that are not in your repertoire. Tap one, then Add an answer.',
      unanswered: 'Opponent moves that are in your repertoire, but you never added a reply to them.',
    }[tab]));
    panel.replaceChildren(...parts);
    showSelected();
  }

  render();
  // First visit with usernames set but nothing fetched yet: fetch right away.
  const d = loadGames();
  if ((s().lichessUser || s().chesscomUser) && !d.checkedAt) check();

  return () => board.destroy();
}
