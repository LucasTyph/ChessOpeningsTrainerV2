// Repertoire editor: browse the move tree, add/remove moves, import/export PGN,
// and list coverage gaps.

import { Chess } from 'chess.js';
import { state, save, touchTrees, countMoves, getTreeVersion } from './store.js';
import { getDeck, moveState } from './srs.js';
import { nameForLine, splitName } from './openings.js';
import { findGaps } from './gaps.js';
import { importPgn, exportPgn, parseMoveText, addMoves } from './pgn.js';
import { knownMoves, exploreRows, compact } from './explore.js';
import { lichessAuth, describeExplorer, onLichessChange, explore } from './lichess.js';
import { scanGaps, percent } from './gapscan.js';
import { metInGames, getGamesVersion } from './games.js';
import { createBoard } from './board.js';
import { h, modal, confirmDialog, toast, download, pickFiles, formatLine } from './ui.js';

const MAX_GAPS = 150;
const moveLabel = (san, ply) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'} ${san}`;
const canHover = () => window.matchMedia?.('(hover: hover)').matches;

let rememberedColor = 'white';
let rememberedView = 'moves';
let pendingOpen = null; // a position to show when the screen opens (from Your games)

/** Show a position in the repertoire: { color, sans, san?, type? } like a gap. */
export function openInRepertoire(request, go) {
  pendingOpen = request;
  go('repertoire');
}

export function mountRepertoire(root) {
  const request = pendingOpen;
  pendingOpen = null;
  if (request) rememberedColor = request.color;
  let color = rememberedColor;
  let path = []; // nodes from the root to the selected move
  let view = rememberedView; // 'moves' | 'explore' | 'gaps'
  let known = null; // known moves for the current position: { source, moves }
  let knownFor = null; // position + source `known` belongs to
  let hideUndo = null; // closes the last "Added … Undo" toast
  let typed = ''; // text in the Add moves box, kept across redraws
  let allGaps = false; // also list the rarer book replies
  let hint = null; // arrow to show on the next board update
  let gapCache = null; // { key, gaps }
  let scan = null; // game-data gap scan: { key, result, controller }
  let lastView = null; // view drawn last, to keep the list's scroll position
  let metCache = null; // { key, met }

  /** Gap -> number of your games it came up in. */
  function met() {
    const key = `${color}|${getTreeVersion()}|${getGamesVersion()}`;
    if (!metCache || metCache.key !== key) metCache = { key, met: metInGames(color, state.trees) };
    return metCache.met;
  }
  const metCount = (g) => met().get(`${g.sans.join(' ')}|${g.san}`) || 0;
  /** Gaps met in your games first (most often first), otherwise as they were. */
  const metFirst = (gaps) => gaps.map((g, i) => [g, i]).sort((a, b) => metCount(b[0]) - metCount(a[0]) || a[1] - b[1]).map(([g]) => g);
  const metTag = (g) => { const n = metCount(g); return n ? h('span.gap-met', { title: `Came up in ${n} of your games` }, `met ${n}×`) : null; };

  const boardEl = h('div.board');
  const panel = h('div.panel.rep');
  root.append(h('div.layout', h('div.board-wrap', boardEl), panel));
  const board = createBoard(boardEl, { onUserMove });

  const tree = () => state.trees[color];
  const parentOf = (i) => (i === 0 ? tree() : path[i - 1]);

  function position() {
    const chess = new Chess();
    let last = null;
    for (const n of path) last = chess.move(n.san);
    return { chess, last };
  }

  function changed() {
    touchTrees();
    save();
  }

  function sync() {
    const { chess, last } = position();
    board.show(chess, { orientation: color, movable: 'both', lastMove: last ? [last.from, last.to] : null });
    board.arrows(hint ? [hint] : []);
    hint = null;
    render();
  }

  function onUserMove({ from, to, promotion }) {
    const { chess } = position();
    let mv;
    try { mv = chess.move({ from, to, promotion }); } catch { return sync(); }
    addMove(mv.san, true);
  }

  /** Add a move after the current position (if new); `go` also moves there. */
  function addMove(san, go) {
    const parent = path.length ? path[path.length - 1] : tree();
    const ply = path.length;
    let child = parent.children.find((c) => c.san === san);
    const isNew = !child;
    if (isNew) {
      child = { san, children: [] };
      parent.children.push(child);
      changed();
      if (hideUndo) hideUndo();
      hideUndo = toast(`Added ${moveLabel(san, ply)}`, 'ok', { label: 'Undo', run: () => undoAdd(parent, child) });
    }
    if (go) {
      path.push(child);
      sync();
    } else render();
  }

  function undoAdd(parent, child) {
    if (child.children.length) return toast('Moves were added after it; use Delete move instead', 'bad');
    const i = parent.children.indexOf(child);
    if (i < 0) return;
    parent.children.splice(i, 1);
    changed();
    const at = path.indexOf(child);
    if (at >= 0) path = path.slice(0, at);
    sync();
  }

  /** Add typed moves, from the start ("1. e4 …") or from the current position. */
  function addTyped() {
    const { fromStart, words } = parseMoveText(typed);
    if (!words.length) return toast('Type some moves first, e.g. Nf3 Nc6', 'bad');
    const base = fromStart ? [] : path.slice();
    const chess = new Chess();
    for (const n of base) chess.move(n.san);
    const res = addMoves(base.length ? base[base.length - 1] : tree(), chess, words);
    if (res.added) changed();
    if (res.nodes.length) path = [...base, ...res.nodes];
    const added = `${res.added} new move${res.added === 1 ? '' : 's'}`;
    if (res.error) toast(res.nodes.length ? `Added ${added}, then stopped: ${res.error}` : res.error, 'bad');
    else {
      toast(res.added ? `Added ${added}` : 'Those moves are already in your repertoire', 'ok');
      typed = '';
    }
    sync();
  }

  function goTo(newPath) {
    path = newPath;
    sync();
  }

  const back = () => path.length && goTo(path.slice(0, -1));
  const forward = () => {
    const parent = path.length ? path[path.length - 1] : tree();
    if (parent.children.length) goTo([...path, parent.children[0]]);
  };
  const toEnd = () => {
    const p = path.slice();
    let node = p.length ? p[p.length - 1] : tree();
    while (node.children.length) { node = node.children[0]; p.push(node); }
    goTo(p);
  };

  async function removeCurrent() {
    if (!path.length) return;
    const node = path[path.length - 1];
    const after = countMoves(node);
    const ok = await confirmDialog('Delete move',
      after ? `Delete ${node.san} and the ${after} move${after === 1 ? '' : 's'} that follow it?` : `Delete ${node.san}?`,
      { ok: 'Delete', danger: true });
    if (!ok) return;
    const parent = parentOf(path.length - 1);
    parent.children = parent.children.filter((c) => c !== node);
    changed();
    goTo(path.slice(0, -1));
  }

  function makeMain() {
    const node = path[path.length - 1];
    const parent = parentOf(path.length - 1);
    parent.children = [node, ...parent.children.filter((c) => c !== node)];
    changed();
    render();
  }

  function setView(v) {
    view = rememberedView = v;
    render();
  }

  function setColor(c) {
    color = rememberedColor = c;
    path = [];
    sync();
  }

  // ---------- import / export ----------

  function openImport() {
    modal('Import PGN', (close) => {
      let target = color;
      const area = h('textarea.input.pgn-area', { placeholder: 'Paste PGN here, or choose a file…', spellcheck: 'false' });
      const seg = h('div.seg');
      const drawSeg = () => seg.replaceChildren(...['white', 'black'].map((c) =>
        h(`button.seg-btn${target === c ? '.on' : ''}`, { onclick: () => { target = c; drawSeg(); } },
          h(`span.side-chip.small.${c}`), c === 'white' ? 'I play White' : 'I play Black')));
      drawSeg();
      const run = () => {
        const text = area.value.trim();
        if (!text) return toast('Nothing to import yet', 'bad');
        const res = importPgn(text, state.trees[target]);
        changed();
        close();
        if (target !== color) { color = rememberedColor = target; path = []; }
        sync();
        if (!res.games) toast('No moves found in that PGN', 'bad');
        else toast(`Added ${res.added} new move${res.added === 1 ? '' : 's'} from ${res.games} game${res.games === 1 ? '' : 's'}`
          + (res.errors.length ? ` · ${res.errors.length} problem${res.errors.length === 1 ? '' : 's'} skipped` : ''), res.errors.length ? 'warn' : 'ok');
        if (res.errors.length) console.warn('PGN import problems:\n' + res.errors.join('\n'));
      };
      return h('div',
        h('p.modal-text', 'Lines are merged into the repertoire you choose. Variations and comments are kept; moves you already have are not duplicated.'),
        seg,
        area,
        h('div.modal-actions',
          h('button.btn.ghost', {
            onclick: async () => {
              const files = await pickFiles('.pgn,.txt', true);
              if (files.length) area.value = files.map((f) => f.text).join('\n\n');
            },
          }, 'Choose file…'),
          h('div.spacer'),
          h('button.btn.ghost', { onclick: () => close() }, 'Cancel'),
          h('button.btn.primary', { onclick: run }, 'Import'),
        ),
      );
    });
  }

  function doExport() {
    if (!tree().children.length) return toast('This repertoire is empty', 'bad');
    download(`${color}-repertoire.pgn`, exportPgn(tree(), color), 'application/x-chess-pgn');
  }

  // ---------- coverage gaps ----------

  function gaps() {
    const key = `${color}:${getTreeVersion()}`;
    if (!gapCache || gapCache.key !== key) gapCache = { key, gaps: findGaps(color) };
    return gapCache.gaps;
  }

  /** Jump to the position of a gap so the missing moves can be added. */
  function openGap(gap) {
    view = rememberedView = 'moves';
    const label = moveLabel(gap.san, gap.sans.length);
    if (gap.type === 'unanswered') {
      const parent = gap.nodes.length ? gap.nodes[gap.nodes.length - 1] : tree();
      const node = parent.children.find((c) => c.san === gap.san);
      toast(`Play your answer to ${label} on the board`);
      return goTo(node ? [...gap.nodes, node] : gap.nodes.slice());
    }
    path = gap.nodes.slice();
    try {
      const { chess } = position();
      const mv = chess.move(gap.san);
      hint = { from: mv.from, to: mv.to, brush: 'yellow' };
    } catch { hint = null; }
    toast(`Play ${label} on the board, then your answer`);
    sync();
  }

  /** The game-data scan for the current colour, tree and settings; started when needed. */
  function gameScan() {
    const st = state.settings;
    const key = `${color}|${getTreeVersion()}|${describeExplorer(st)}|${st.gapShare}|${st.gapReach}`;
    if (scan && scan.key === key) return scan;
    if (scan) scan.controller.abort();
    const my = { key, result: null, controller: new AbortController(), drawnAt: 0 };
    scan = my;
    const update = (res) => {
      my.result = res;
      if (scan !== my || view !== 'gaps') return;
      // Redraw at most a few times a second while scanning.
      const finished = res.done || res.error || res.aborted;
      if (finished || Date.now() - my.drawnAt > 400) { my.drawnAt = Date.now(); render(); }
    };
    scanGaps(tree(), color, {
      getMoves: (fen) => explore(fen, state.settings),
      minReach: (st.gapReach ?? 1) / 100,
      minShare: (st.gapShare ?? 5) / 100,
      signal: my.controller.signal,
      onUpdate: update,
    }).then(update);
    return my;
  }

  function restartScan() {
    if (scan) scan.controller.abort();
    scan = null;
    render();
  }

  function renderGaps() {
    if (!lichessAuth()) return renderBookGaps();
    const sc = gameScan();
    const r = sc.result;
    const running = !r || (!r.done && !r.error && !r.aborted);
    const all = r ? r.gaps : [];
    const common = all.filter((g) => g.common);
    const shown = allGaps ? all : common;
    const list = metFirst(shown).slice(0, MAX_GAPS);
    const side = color === 'white' ? 'White' : 'Black';

    const box = h('div.tree.gaps');
    if (!list.length) {
      box.append(h('div.tree-empty',
        h('strong', running ? 'Checking your lines…' : all.length ? 'No common gaps' : 'No gaps found'),
        h('span', running
          ? 'Looking up each position where your opponent moves, most frequent first.'
          : all.length
            ? `Every reply played in at least ${state.settings.gapShare ?? 5}% of games has an answer. Rarer ones are under "Show rare too".`
            : 'Every reply in the game data has an answer in your repertoire.')));
    }
    for (const g of list) {
      const where = g.sans.length ? `after ${formatLine(g.sans)} · ` : '';
      const played = g.share ? `played in ${percent(g.share)} of games here` : 'not in the game data';
      box.append(h('button.gap', { onclick: () => openGap(g) },
        h('div.gap-top',
          h('span.gap-move', moveLabel(g.san, g.sans.length)),
          g.name ? h('span.gap-name', splitName(g.name).title) : null,
          metTag(g),
          g.type === 'unanswered' ? h('span.gap-tag', 'no answer') : null,
          h('span.gap-weight', {
            title: g.weight === null ? 'In a line too rare to check' : `You would meet this in about ${percent(g.weight)} of your games as ${side}`,
          }, g.weight === null ? 'rare' : percent(g.weight))),
        h('div.gap-line', where + played)));
    }

    const checked = r ? r.checked : 0;
    const positions = `${checked} position${checked === 1 ? '' : 's'}`;
    const status = running
      ? h('div.scan-status', h('span.scan-dot'), `Checking… ${positions} so far`,
        h('button.btn.ghost.small', { onclick: () => { sc.controller.abort(); } }, 'Stop'))
      : r.error
        ? h('div.scan-status.bad', h('span', `Stopped: ${r.error.message}`), h('button.btn.ghost.small', { onclick: restartScan }, 'Try again'))
        : r.aborted
          ? h('div.scan-status', h('span', `Stopped after ${positions}`), h('button.btn.ghost.small', { onclick: restartScan }, 'Continue'))
          : h('div.scan-status', h('span', `${positions} checked · ${describeExplorer(state.settings)}`));

    const head = h('div.gap-head',
      h('span', `${shown.length} ${allGaps ? 'gaps' : 'common gaps'}${list.length < shown.length ? `, first ${list.length} shown` : ''}`),
      all.length > common.length
        ? h('button.btn.ghost.small', { onclick: () => { allGaps = !allGaps; render(); } }, allGaps ? 'Common only' : 'Show rare too')
        : null);
    return [head, status, box];
  }

  function gapsFootnote() {
    if (!lichessAuth()) {
      return h('div.footnote', 'Opponent moves you have no answer to. The count is how many named opening-book lines follow that move: a rough guide, not game statistics. Connect Lichess in Settings to rank gaps by how often they are played.');
    }
    const side = color === 'white' ? 'White' : 'Black';
    return h('div.footnote', `Ranked by how often you would meet each move: the share of your games as ${side} that reach the position, times how often the move is played there. Lines reached in under ${state.settings.gapReach ?? 1}% of your games are not checked.`);
  }

  function renderBookGaps() {
    const all = gaps();
    const common = all.filter((g) => g.common);
    const list = metFirst(allGaps ? all : common).slice(0, MAX_GAPS);
    const box = h('div.tree.gaps');
    if (!list.length) {
      box.append(h('div.tree-empty',
        h('strong', all.length ? 'No common gaps' : 'No gaps found'),
        h('span', all.length
          ? 'Every common reply in the opening book has an answer. Rarer replies are still listed under "Show rare too".'
          : 'The opening book has no replies you are missing here.')));
    }
    for (const g of list) {
      box.append(h('button.gap', { onclick: () => openGap(g) },
        h('div.gap-top',
          h('span.gap-move', moveLabel(g.san, g.sans.length)),
          g.name ? h('span.gap-name', splitName(g.name).title) : null,
          metTag(g),
          g.type === 'unanswered' ? h('span.gap-tag', 'no answer') : h('span.gap-share', `${g.lines} ${g.lines === 1 ? 'line' : 'lines'}`)),
        g.sans.length ? h('div.gap-line', `after ${formatLine(g.sans)}`) : null));
    }
    const head = h('div.gap-head',
      h('span', `${allGaps ? all.length : common.length} ${allGaps ? 'gaps' : 'common gaps'}${list.length < (allGaps ? all.length : common.length) ? `, first ${list.length} shown` : ''}`),
      all.length > common.length
        ? h('button.btn.ghost.small', { onclick: () => { allGaps = !allGaps; render(); } }, allGaps ? 'Common only' : 'Show rare too')
        : null);
    return [head, box];
  }

  // ---------- explore ----------

  function renderExplore() {
    const { chess } = position();
    const fen = chess.fen();
    const parent = path.length ? path[path.length - 1] : tree();
    const ply = path.length;
    const mine = (ply % 2 === 0) === (color === 'white');

    const key = `${fen}|${lichessAuth() ? describeExplorer(state.settings) : 'book'}`;
    if (knownFor !== key) {
      knownFor = key;
      known = null;
      // A short pause first, so stepping quickly through moves does not send a request for each.
      setTimeout(() => {
        if (knownFor !== key) return;
        knownMoves(fen, state.settings).then((res) => {
          if (knownFor !== key) return;
          known = res;
          if (view === 'explore') render();
        });
      }, lichessAuth() ? 200 : 0);
    }

    const games = known?.source === 'games';
    const rows = exploreRows(known?.moves || [], parent.children, known?.total || null);
    const list = h('div.tree.explore',
      h('div.ex-head',
        h('span', mine ? 'Your move' : 'Their replies'),
        h('span.ex-head-n', !known ? 'Loading…' : rows.some((r) => r.n) ? (games ? 'Games' : 'Lines') : '')));

    if (!rows.length && known) {
      list.append(h('div.tree-empty',
        h('strong', chess.isGameOver() ? 'The game is over here' : 'No known moves here'),
        h('span', `${games ? 'No games in the database reach' : 'The opening book has nothing for'} this position. Play a move on the board or type one below to add it.`)));
    }

    for (const row of rows) {
      let mv = null;
      try { mv = chess.move(row.san); chess.undo(); } catch { /* not legal */ }
      const node = row.node;
      const status = node
        ? (!mine && !node.children.length
          ? h('span.gap-tag', 'no answer')
          : h('span.ex-in', { title: 'In your repertoire' }, row.main && parent.children.length > 1 ? '✓ main' : '✓'))
        : h('button.ex-add', {
          title: `Add ${row.san} without moving`, 'aria-label': `Add ${row.san}`,
          onclick: (e) => { e.stopPropagation(); addMove(row.san, false); },
        }, '+');
      const go = () => (node ? goTo([...path, node]) : addMove(row.san, true));
      list.append(h(`div.ex-row${node ? '.in' : ''}${mine ? '.mine' : ''}`, {
        role: 'button', tabindex: 0,
        title: node ? `Go to ${row.san}` : `Add ${row.san} and go there`,
        onclick: go,
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } },
        onmouseenter: mv && canHover() ? () => board.arrows([{ from: mv.from, to: mv.to, brush: 'paleBlue' }]) : null,
        onmouseleave: mv && canHover() ? () => board.arrows([]) : null,
      },
      h('span.ex-move',
        mine && node ? h(`span.dot-st.st-${moveState(getDeck().keyOf.get(node))}`) : null,
        moveLabel(row.san, ply)),
      h('span.ex-share', row.share ? `${row.share >= 0.1 ? Math.round(row.share * 100) : (row.share * 100).toFixed(1).replace(/\.0$/, '')}%` : ''),
      games && row.n ? resultBar(row) : h('span.ex-bar', row.share ? h('span.ex-fill', { style: `width:${Math.max(2, Math.round(row.share * 100))}%` }) : null),
      h('span.ex-n', row.n ? compact(row.n) : ''),
      h('span.ex-status', status)));
    }

    const input = h('input.input', {
      type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', value: typed,
      oninput: (e) => { typed = e.target.value; },
      placeholder: path.length ? 'Type moves to add from here, e.g. Nf3 Nc6' : 'Type moves to add, e.g. 1. e4 e5 2. Nf3',
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } },
    });
    const addBox = h('div.add-line', input, h('button.btn.small', { onclick: addTyped }, 'Add'));
    return [list, addBox];
  }

  function resultBar(row) {
    const pct = (x) => Math.round((x / row.n) * 100);
    const w = pct(row.white); const d = pct(row.draws); const b = Math.max(0, 100 - w - d);
    return h('span.ex-res', { title: `White wins ${w}% · draws ${d}% · Black wins ${b}%` },
      h('span.res-w', { style: `flex:${w}` }), h('span.res-d', { style: `flex:${d}` }), h('span.res-b', { style: `flex:${b}` }));
  }

  function exploreFootnote() {
    if (!known) return h('div.footnote', ' ');
    if (known.source === 'games') {
      return h('div.footnote', `${known.label}: ${compact(known.total)} games reach this position. The bar shows White wins, draws and Black wins. + adds a move without going to it.`);
    }
    return h('div.footnote', ...[
      known.note ? h('span.warn-text', known.note, ' ') : null,
      'From the built-in opening book: counts are named lines that follow, not games. ',
      known.note ? null : 'Connect a Lichess account in Settings for real game numbers. ',
      '+ adds a move without going to it.',
    ].filter(Boolean));
  }

  // ---------- rendering ----------

  function moveEl(node, nodePath, ply, forceNumber) {
    const num = Math.floor(ply / 2) + 1;
    const label = ply % 2 === 0 ? `${num}. ${node.san}` : forceNumber ? `${num}… ${node.san}` : node.san;
    const mine = (ply % 2 === 0) === (color === 'white');
    const active = path.length && path[path.length - 1] === node;
    const st = mine ? `.st-${moveState(getDeck().keyOf.get(node))}` : '';
    return h(`span.mv${mine ? '.mine' : ''}${st}${active ? '.active' : ''}`, { onclick: () => goTo(nodePath) }, label);
  }

  function renderLine(container, parent, parentPath, ply, forceNumber) {
    let p = parent;
    let pp = parentPath;
    while (p.children.length) {
      const [main, ...vars] = p.children;
      const mainPath = [...pp, main];
      container.append(moveEl(main, mainPath, ply, forceNumber), ' ');
      forceNumber = false;
      if (main.comment) { container.append(h('span.cmt', main.comment), ' '); forceNumber = true; }
      if (vars.length) {
        const block = h('div.vars');
        for (const v of vars) {
          const row = h('div.var');
          const vPath = [...pp, v];
          row.append(moveEl(v, vPath, ply, true), ' ');
          if (v.comment) row.append(h('span.cmt', v.comment), ' ');
          renderLine(row, v, vPath, ply + 1, !!v.comment);
          block.append(row);
        }
        container.append(block);
        forceNumber = true;
      }
      p = main;
      pp = mainPath;
      ply++;
    }
  }

  function render() {
    const node = path.length ? path[path.length - 1] : null;
    const parent = node ? parentOf(path.length - 1) : null;
    const openingName = nameForLine(path.map((n) => n.san));
    const opening = openingName ? splitName(openingName) : null;
    const treeBox = h('div.tree');
    if (tree().children.length) renderLine(treeBox, tree(), [], 0, false);
    else treeBox.append(h('div.tree-empty',
      h('strong', 'No moves yet'),
      h('span', `Play moves on the board to build your ${color === 'white' ? 'White' : 'Black'} repertoire, or import a PGN.`)));

    const note = node && h('input.input', {
      type: 'text', placeholder: `Note for ${node.san} (shown after you answer)`, value: node.comment || '',
      onchange: (e) => {
        const v = e.target.value.trim();
        if (v) node.comment = v; else delete node.comment;
        changed();
        render();
      },
    });

    const prevScroll = lastView === view ? panel.querySelector('.tree')?.scrollTop || 0 : 0;
    panel.replaceChildren(...[
      h('div.rep-head',
        h('div.seg', ['white', 'black'].map((c) =>
          h(`button.seg-btn${color === c ? '.on' : ''}`, { onclick: () => setColor(c) },
            h(`span.side-chip.small.${c}`), c === 'white' ? 'White' : 'Black',
            h('span.seg-n', countMoves(state.trees[c]))))),
        h('div.rep-io',
          h('button.btn.small', { onclick: openImport }, 'Import PGN'),
          h('button.btn.small', { onclick: doExport }, 'Export PGN'),
        ),
      ),
      view === 'gaps' ? null : h('div.rep-mode', h(`span.side-chip.small.${color}`), `Editing ${color === 'white' ? 'White' : 'Black'}: play a move on the board${view === 'explore' ? ' or pick one below' : ' or use Explore'} to add it`),
      h('div.rep-tabs',
        ['moves', 'explore', 'gaps'].map((v) => h(`button.tab${view === v ? '.on' : ''}`, { onclick: () => setView(v) },
          { moves: 'Moves', explore: 'Explore', gaps: 'Gaps' }[v])),
        h('div.spacer'),
        opening ? h('div.opening', { title: opening.title }, h('span.eco', opening.eco), opening.title) : null,
      ),
      ...(view === 'gaps' ? renderGaps() : view === 'explore' ? renderExplore() : [treeBox]),
      view === 'moves' ? note : null,
      h('div.rep-nav',
        h('button.btn.icon', { title: 'Start (↑)', onclick: () => goTo([]), disabled: !node }, '⏮'),
        h('button.btn.icon', { title: 'Back (←)', onclick: back, disabled: !node }, '◀'),
        h('button.btn.icon', { title: 'Forward (→)', onclick: forward }, '▶'),
        h('button.btn.icon', { title: 'End (↓)', onclick: toEnd }, '⏭'),
        h('div.spacer'),
        node && parent.children[0] !== node ? h('button.btn.small', { onclick: makeMain, title: 'Make this the main line' }, 'Make main') : null,
        h('button.btn.small.danger-ghost', { onclick: removeCurrent, disabled: !node }, 'Delete move'),
      ),
      view === 'explore'
        ? exploreFootnote()
        : view === 'gaps'
        ? gapsFootnote()
        : h('div.footnote',
          h('div.legend', ['new', 'learn', 'young', 'mature'].map((k) =>
            h('span.legend-item', h(`span.dot-st.st-${k}`), { new: 'New', learn: 'Learning', young: 'Young', mature: 'Mature' }[k]))),
          'The dotted moves are yours, the ones you get quizzed on.'),
    ].filter(Boolean));
    if (view !== 'moves' && prevScroll) {
      const list = panel.querySelector('.tree');
      if (list) list.scrollTop = prevScroll;
    }
    lastView = view;
    const act = treeBox.querySelector('.mv.active');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    const map = { ArrowLeft: back, ArrowRight: forward, ArrowUp: () => goTo([]), ArrowDown: toEnd };
    if (map[e.key]) { e.preventDefault(); map[e.key](); }
  };
  document.addEventListener('keydown', onKey);

  if (request) {
    // Walk to the position by its moves; stop where the tree ends.
    const nodes = [];
    let node = tree();
    for (const san of request.sans) {
      const next = node.children.find((c) => c.san === san);
      if (!next) break;
      nodes.push(next);
      node = next;
    }
    if (request.san && nodes.length === request.sans.length) openGap({ type: request.type || 'missing', nodes, sans: request.sans, san: request.san });
    else goTo(nodes);
  } else sync();

  // Connecting or disconnecting Lichess (e.g. in another tab) changes the data source.
  const offLichess = onLichessChange(() => { knownFor = null; if (scan) scan.controller.abort(); scan = null; render(); });

  return () => {
    offLichess();
    if (scan) scan.controller.abort();
    document.removeEventListener('keydown', onKey);
    board.destroy();
  };
}
