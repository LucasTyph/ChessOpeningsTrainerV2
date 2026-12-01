// The Explore tab of the repertoire editor: the known moves for the current
// position (Lichess game data or the opening book), and a box to type moves.

import { state } from '../store.js';
import { getDeck, moveState } from '../srs.js';
import { parseMoveText, addMoves } from '../pgn.js';
import { knownMoves, exploreRows } from '../explore.js';
import { lichessAuth, describeExplorer } from '../lichess.js';
import { h, toast, canHover, onEnter } from '../ui.js';
import { moveLabel, shortPercent, compact } from '../format.js';

/** `ed`: the editor (see mountRepertoire). Returns { render, footnote, reset }. */
export function createExplore(ed) {
  let known = null; // known moves for the current position: { source, label, total, moves, note }
  let knownFor = null; // position + source `known` belongs to
  let typed = ''; // text in the Add moves box, kept across redraws

  /** Add typed moves, from the start ("1. e4 …") or from the current position. */
  function addTyped() {
    const { fromStart, words } = parseMoveText(typed);
    if (!words.length) return toast('Type some moves first, e.g. Nf3 Nc6', 'bad');
    const base = fromStart ? [] : ed.path().slice();
    const { chess } = ed.position(base);
    const res = addMoves(base.length ? base[base.length - 1] : ed.tree(), chess, words);
    if (res.added) ed.changed();
    const added = `${res.added} new move${res.added === 1 ? '' : 's'}`;
    if (res.error) toast(res.nodes.length ? `Added ${added}, then stopped: ${res.error}` : res.error, 'bad');
    else {
      toast(res.added ? `Added ${added}` : 'Those moves are already in your repertoire', 'ok');
      typed = '';
    }
    ed.goTo(res.nodes.length ? [...base, ...res.nodes] : ed.path());
  }

  /** Look up the moves for `fen` unless already done; redraws when they arrive. */
  function load(fen) {
    const key = `${fen}|${lichessAuth() ? describeExplorer(state.settings) : 'book'}`;
    if (knownFor === key) return;
    knownFor = key;
    known = null;
    // A short pause first, so stepping quickly through moves does not send a request for each.
    setTimeout(() => {
      if (knownFor !== key) return;
      knownMoves(fen, state.settings).then((res) => {
        if (knownFor !== key) return;
        known = res;
        if (ed.showing('explore')) ed.render();
      });
    }, lichessAuth() ? 200 : 0);
  }

  function resultBar(row) {
    const pct = (x) => Math.round((x / row.n) * 100);
    const w = pct(row.white);
    const d = pct(row.draws);
    const b = Math.max(0, 100 - w - d);
    return h('span.ex-res', { title: `White wins ${w}% · draws ${d}% · Black wins ${b}%` },
      h('span.res-w', { style: `flex:${w}` }), h('span.res-d', { style: `flex:${d}` }), h('span.res-b', { style: `flex:${b}` }));
  }

  function render() {
    const { chess } = ed.position();
    const path = ed.path();
    const parent = ed.current();
    const ply = path.length;
    const mine = (ply % 2 === 0) === (ed.color() === 'white');
    load(chess.fen());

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
          onclick: (e) => { e.stopPropagation(); ed.addMove(row.san, false); },
        }, '+');
      const open = () => (node ? ed.goTo([...path, node]) : ed.addMove(row.san, true));
      const hover = mv && canHover();
      list.append(h(`div.ex-row${node ? '.in' : ''}${mine ? '.mine' : ''}`, {
        role: 'button', tabindex: 0,
        title: node ? `Go to ${row.san}` : `Add ${row.san} and go there`,
        onclick: open,
        onkeydown: onEnter(open),
        onmouseenter: hover ? () => ed.board.arrows([{ from: mv.from, to: mv.to, brush: 'paleBlue' }]) : null,
        onmouseleave: hover ? () => ed.board.arrows([]) : null,
      },
      h('span.ex-move',
        mine && node ? h(`span.dot-st.st-${moveState(getDeck().keyOf.get(node))}`) : null,
        moveLabel(row.san, ply)),
      h('span.ex-share', row.share ? shortPercent(row.share) : ''),
      games && row.n ? resultBar(row) : h('span.ex-bar', row.share ? h('span.ex-fill', { style: `width:${Math.max(2, Math.round(row.share * 100))}%` }) : null),
      h('span.ex-n', row.n ? compact(row.n) : ''),
      h('span.ex-status', status)));
    }

    const input = h('input.input', {
      type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', value: typed,
      oninput: (e) => { typed = e.target.value; },
      placeholder: path.length ? 'Type moves to add from here, e.g. Nf3 Nc6' : 'Type moves to add, e.g. 1. e4 e5 2. Nf3',
      onkeydown: onEnter(addTyped),
    });
    const addBox = h('div.add-line', input, h('button.btn.small', { onclick: addTyped }, 'Add'));
    return [list, addBox];
  }

  function footnote() {
    if (!known) return h('div.footnote', ' ');
    if (known.source === 'games') {
      return h('div.footnote', `${known.label}: ${compact(known.total)} games reach this position. The bar shows White wins, draws and Black wins. + adds a move without going to it.`);
    }
    return h('div.footnote',
      known.note ? h('span.warn-text', known.note, ' ') : null,
      'From the built-in opening book: counts are named lines that follow, not games. ',
      known.note ? null : 'Connect a Lichess account in Settings for real game numbers. ',
      '+ adds a move without going to it.');
  }

  /** Forget the loaded moves, e.g. after connecting Lichess. */
  const reset = () => { knownFor = null; };

  return { render, footnote, reset };
}
