// Repertoire editor: browse the move tree, add/remove moves and import/export
// PGN. The Explore and Gaps tabs are in repertoire-explore.js and
// repertoire-gaps.js; they work on the editor through the `ed` object below.

import { Chess } from 'chess.js';
import { state, save, touchTrees } from '../store.js';
import { getDeck, moveState } from '../srs.js';
import { nameForLine, splitName } from '../openings.js';
import { importPgn, exportPgn } from '../pgn.js';
import { onLichessChange } from '../lichess.js';
import { countMoves, nodesAlong } from '../tree.js';
import { createBoard } from '../board.js';
import { h, modal, confirmDialog, toast, download, pickFiles, segmented } from '../ui.js';
import { moveLabel, plural, sideName, STAGE_LABELS } from '../format.js';
import { createExplore } from './repertoire-explore.js';
import { createGaps } from './repertoire-gaps.js';

// Kept while the app is open, so coming back shows the same colour and tab.
let rememberedColor = 'white';
let rememberedView = 'moves';

/** The two colour buttons, with the number of moves in each tree. */
const colorChoice = (current, pick, withCounts) => segmented(['white', 'black'].map((c) => [c, [
  h(`span.side-chip.small.${c}`),
  withCounts ? sideName(c) : `I play ${sideName(c)}`,
  withCounts ? h('span.seg-n', countMoves(state.trees[c])) : null,
]]), current, pick);

/**
 * params (optional): a position to open, { color, sans, san?, type? } like a
 * gap: with `san`, the board shows that move to be answered.
 */
export function mountRepertoire(root, { params }) {
  if (params) rememberedColor = params.color;
  let color = rememberedColor;
  let path = []; // nodes from the root to the selected move
  let view = rememberedView; // 'moves' | 'explore' | 'gaps'
  let hideUndo = null; // closes the last "Added … Undo" toast
  let hint = null; // arrow to show on the next board update
  let lastView = null; // view drawn last, to keep the list's scroll position

  const boardEl = h('div.board');
  const panel = h('div.panel.rep');
  root.append(h('div.layout', h('div.board-wrap', boardEl), panel));
  const board = createBoard(boardEl, { onUserMove });

  const tree = () => state.trees[color];
  /** The selected move's node, or the root at the start. */
  const current = () => (path.length ? path[path.length - 1] : tree());
  const parentOf = (i) => (i === 0 ? tree() : path[i - 1]);

  /** The position after `nodes` (the current path by default), and its last move. */
  function position(nodes = path) {
    const chess = new Chess();
    let last = null;
    for (const n of nodes) last = chess.move(n.san);
    return { chess, last };
  }

  function changed() {
    touchTrees();
    save();
  }

  /** Redraw the board and the panel for the current position. */
  function refresh() {
    const { chess, last } = position();
    board.show(chess, { orientation: color, movable: 'both', lastMove: last ? [last.from, last.to] : null });
    board.arrows(hint ? [hint] : []);
    hint = null;
    render();
  }

  function onUserMove({ from, to, promotion }) {
    const { chess } = position();
    let mv;
    try { mv = chess.move({ from, to, promotion }); } catch { return refresh(); }
    addMove(mv.san, true);
  }

  /** Add a move after the current position (if new); `andGo` also moves there. */
  function addMove(san, andGo) {
    const parent = current();
    const ply = path.length;
    let child = parent.children.find((c) => c.san === san);
    if (!child) {
      child = { san, children: [] };
      parent.children.push(child);
      changed();
      if (hideUndo) hideUndo();
      hideUndo = toast(`Added ${moveLabel(san, ply)}`, 'ok', { label: 'Undo', run: () => undoAdd(parent, child) });
    }
    if (andGo) {
      path.push(child);
      refresh();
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
    refresh();
  }

  function goTo(newPath) {
    path = newPath;
    refresh();
  }

  const back = () => path.length && goTo(path.slice(0, -1));
  const forward = () => {
    const node = current();
    if (node.children.length) goTo([...path, node.children[0]]);
  };
  const toEnd = () => {
    const p = path.slice();
    let node = current();
    while (node.children.length) { node = node.children[0]; p.push(node); }
    goTo(p);
  };

  async function removeCurrent() {
    if (!path.length) return;
    const node = current();
    const after = countMoves(node);
    const ok = await confirmDialog('Delete move',
      after ? `Delete ${node.san} and the ${plural(after, 'move')} that follow it?` : `Delete ${node.san}?`,
      { ok: 'Delete', danger: true });
    if (!ok) return;
    const parent = parentOf(path.length - 1);
    parent.children = parent.children.filter((c) => c !== node);
    changed();
    goTo(path.slice(0, -1));
  }

  function makeMain() {
    const node = current();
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
    refresh();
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
    refresh();
  }

  // What the Explore and Gaps tabs may use.
  const ed = {
    board, tree, current, position, goTo, addMove, changed, openGap,
    color: () => color,
    path: () => path,
    render: () => render(),
    showing: (v) => view === v,
  };
  const explore = createExplore(ed);
  const gaps = createGaps(ed);

  // ---------- import / export ----------

  function openImport() {
    modal('Import PGN', (close) => {
      let target = color;
      const area = h('textarea.input.pgn-area', { placeholder: 'Paste PGN here, or choose a file…', spellcheck: 'false' });
      let seg = null;
      const drawSeg = () => {
        const next = colorChoice(target, (c) => { target = c; drawSeg(); }, false);
        if (seg) seg.replaceWith(next);
        seg = next;
      };
      drawSeg();
      const run = () => {
        const text = area.value.trim();
        if (!text) return toast('Nothing to import yet', 'bad');
        const res = importPgn(text, state.trees[target]);
        changed();
        close();
        if (target !== color) { color = rememberedColor = target; path = []; }
        refresh();
        const problems = res.errors.length;
        if (!res.games) toast('No moves found in that PGN', 'bad');
        else toast(`Added ${res.added} new move${res.added === 1 ? '' : 's'} from ${plural(res.games, 'game')}`
          + (problems ? ` · ${plural(problems, 'problem')} skipped` : ''), problems ? 'warn' : 'ok');
        if (problems) console.warn('PGN import problems:\n' + res.errors.join('\n'));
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

  // ---------- rendering ----------

  function moveEl(node, nodePath, ply, forceNumber) {
    const label = ply % 2 === 0 || forceNumber ? moveLabel(node.san, ply) : node.san;
    const mine = (ply % 2 === 0) === (color === 'white');
    const active = path.length && current() === node;
    const st = mine ? `.st-${moveState(getDeck().keyOf.get(node))}` : '';
    return h(`span.mv${mine ? '.mine' : ''}${st}${active ? '.active' : ''}`, { onclick: () => goTo(nodePath) }, label);
  }

  /** The main line below `parent`, with its variations indented under it (like pgn.js writes them). */
  function renderTreeLine(container, parent, parentPath, ply, forceNumber) {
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
          renderTreeLine(row, v, vPath, ply + 1, !!v.comment);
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

  function movesTab() {
    const node = path.length ? current() : null;
    const treeBox = h('div.tree');
    if (tree().children.length) renderTreeLine(treeBox, tree(), [], 0, false);
    else treeBox.append(h('div.tree-empty',
      h('strong', 'No moves yet'),
      h('span', `Play moves on the board to build your ${sideName(color)} repertoire, or import a PGN.`)));

    const note = node && h('input.input', {
      type: 'text', placeholder: `Note for ${node.san} (shown after you answer)`, value: node.comment || '',
      onchange: (e) => {
        const v = e.target.value.trim();
        if (v) node.comment = v; else delete node.comment;
        changed();
        render();
      },
    });
    return [treeBox, note];
  }

  function movesFootnote() {
    return h('div.footnote',
      h('div.legend', Object.entries(STAGE_LABELS).map(([k, label]) =>
        h('span.legend-item', h(`span.dot-st.st-${k}`), label))),
      'The dotted moves are yours, the ones you get quizzed on.');
  }

  function render() {
    const node = path.length ? current() : null;
    const parent = node ? parentOf(path.length - 1) : null;
    const openingName = nameForLine(path.map((n) => n.san));
    const opening = openingName ? splitName(openingName) : null;
    const tab = view === 'gaps'
      ? { body: gaps.render(), footnote: gaps.footnote() }
      : view === 'explore'
        ? { body: explore.render(), footnote: explore.footnote() }
        : { body: movesTab(), footnote: movesFootnote() };

    const prevScroll = lastView === view ? panel.querySelector('.tree')?.scrollTop || 0 : 0;
    panel.replaceChildren(...[
      h('div.rep-head',
        colorChoice(color, setColor, true),
        h('div.rep-io',
          h('button.btn.small', { onclick: openImport }, 'Import PGN'),
          h('button.btn.small', { onclick: doExport }, 'Export PGN'),
        ),
      ),
      view === 'gaps' ? null : h('div.rep-mode', h(`span.side-chip.small.${color}`), `Editing ${sideName(color)}: play a move on the board${view === 'explore' ? ' or pick one below' : ' or use Explore'} to add it`),
      h('div.rep-tabs',
        [['moves', 'Moves'], ['explore', 'Explore'], ['gaps', 'Gaps']].map(([v, label]) =>
          h(`button.tab${view === v ? '.on' : ''}`, { onclick: () => setView(v) }, label)),
        h('div.spacer'),
        opening ? h('div.opening', { title: opening.title }, h('span.eco', opening.eco), opening.title) : null,
      ),
      ...tab.body,
      h('div.rep-nav',
        h('button.btn.icon', { title: 'Start (↑)', onclick: () => goTo([]), disabled: !node }, '⏮'),
        h('button.btn.icon', { title: 'Back (←)', onclick: back, disabled: !node }, '◀'),
        h('button.btn.icon', { title: 'Forward (→)', onclick: forward }, '▶'),
        h('button.btn.icon', { title: 'End (↓)', onclick: toEnd }, '⏭'),
        h('div.spacer'),
        node && parent.children[0] !== node ? h('button.btn.small', { onclick: makeMain, title: 'Make this the main line' }, 'Make main') : null,
        h('button.btn.small.danger-ghost', { onclick: removeCurrent, disabled: !node }, 'Delete move'),
      ),
      tab.footnote,
    ].filter(Boolean));
    if (view !== 'moves' && prevScroll) {
      const list = panel.querySelector('.tree');
      if (list) list.scrollTop = prevScroll;
    }
    lastView = view;
    const act = panel.querySelector('.mv.active');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    const map = { ArrowLeft: back, ArrowRight: forward, ArrowUp: () => goTo([]), ArrowDown: toEnd };
    if (map[e.key]) { e.preventDefault(); map[e.key](); }
  };
  document.addEventListener('keydown', onKey);

  if (params) {
    // Walk to the position by its moves; stop where the tree ends.
    const nodes = nodesAlong(tree(), params.sans);
    if (params.san && nodes.length === params.sans.length) openGap({ type: params.type || 'missing', nodes, sans: params.sans, san: params.san });
    else goTo(nodes);
  } else refresh();

  // Connecting or disconnecting Lichess (e.g. in another tab) changes where moves and gaps come from.
  const offLichess = onLichessChange(() => { explore.reset(); gaps.restart(); });

  return () => {
    offLichess();
    gaps.stop();
    document.removeEventListener('keydown', onKey);
    board.destroy();
  };
}
