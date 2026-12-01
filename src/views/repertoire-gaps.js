// The Gaps tab of the repertoire editor: opponent moves you have no answer
// to. Ranked from Lichess game data when an account is connected
// (gaps-games.js), otherwise from the opening book (gaps-book.js).

import { state, getTreeVersion } from '../store.js';
import { splitName } from '../openings.js';
import { findGaps } from '../gaps-book.js';
import { scanGaps } from '../gaps-games.js';
import { lichessAuth, describeExplorer, explore } from '../lichess.js';
import { metInGames, getGamesVersion } from '../games.js';
import { h } from '../ui.js';
import { moveLabel, formatLine, percent, plural, sideName } from '../format.js';

const MAX_GAPS = 150;

/** `ed`: the editor (see mountRepertoire). Returns { render, footnote, restart, stop }. */
export function createGaps(ed) {
  let allGaps = false; // also list the rarer replies
  let bookCache = null; // { key, gaps }
  let scan = null; // game-data gap scan: { key, result, controller, drawnAt }
  let metCache = null; // { key, met }

  /** Gap -> number of your games it came up in. */
  function met() {
    const key = `${ed.color()}|${getTreeVersion()}|${getGamesVersion()}`;
    if (!metCache || metCache.key !== key) metCache = { key, met: metInGames(ed.color(), state.trees) };
    return metCache.met;
  }
  const metCount = (g) => met().get(`${g.sans.join(' ')}|${g.san}`) || 0;
  /** Gaps met in your games first (most often first), otherwise as they were. */
  const metFirst = (gaps) => gaps.map((g, i) => [g, i]).sort((a, b) => metCount(b[0]) - metCount(a[0]) || a[1] - b[1]).map(([g]) => g);
  const metTag = (g) => {
    const n = metCount(g);
    return n ? h('span.gap-met', { title: `Came up in ${n} of your games` }, `met ${n}×`) : null;
  };

  function bookGaps() {
    const key = `${ed.color()}:${getTreeVersion()}`;
    if (!bookCache || bookCache.key !== key) bookCache = { key, gaps: findGaps(ed.color()) };
    return bookCache.gaps;
  }

  /** The game-data scan for the current colour, tree and settings; started when needed. */
  function gameScan() {
    const st = state.settings;
    const key = `${ed.color()}|${getTreeVersion()}|${describeExplorer(st)}|${st.gapShare}|${st.gapReach}`;
    if (scan && scan.key === key) return scan;
    if (scan) scan.controller.abort();
    const my = { key, result: null, controller: new AbortController(), drawnAt: 0 };
    scan = my;
    const update = (res) => {
      my.result = res;
      if (scan !== my || !ed.showing('gaps')) return;
      // Redraw at most a few times a second while scanning.
      const finished = res.done || res.error || res.aborted;
      if (finished || Date.now() - my.drawnAt > 400) { my.drawnAt = Date.now(); ed.render(); }
    };
    scanGaps(ed.tree(), ed.color(), {
      getMoves: (fen) => explore(fen, state.settings),
      minReach: (st.gapReach ?? 1) / 100,
      minShare: (st.gapShare ?? 5) / 100,
      signal: my.controller.signal,
      onUpdate: update,
    }).then(update);
    return my;
  }

  function stop() {
    if (scan) scan.controller.abort();
  }

  /** Start the game-data scan again from scratch. */
  function restart() {
    stop();
    scan = null;
    ed.render();
  }

  /**
   * The header (count and "Show rare too") and the list of gaps.
   * `empty` is { title, text } for when nothing is listed; `tags(g)` gives
   * the labels at the end of a row, `detail(g)` the line under it.
   */
  function gapList(all, { empty, tags, detail }) {
    const common = all.filter((g) => g.common);
    const shown = allGaps ? all : common;
    const list = metFirst(shown).slice(0, MAX_GAPS);
    const box = h('div.tree.gaps');
    if (!list.length) box.append(h('div.tree-empty', h('strong', empty.title), h('span', empty.text)));
    for (const g of list) {
      box.append(h('button.gap', { onclick: () => ed.openGap(g) },
        h('div.gap-top',
          h('span.gap-move', moveLabel(g.san, g.sans.length)),
          g.name ? h('span.gap-name', splitName(g.name).title) : null,
          metTag(g),
          tags(g)),
        detail(g)));
    }
    const head = h('div.gap-head',
      h('span', `${shown.length} ${allGaps ? 'gaps' : 'common gaps'}${list.length < shown.length ? `, first ${list.length} shown` : ''}`),
      all.length > common.length
        ? h('button.btn.ghost.small', { onclick: () => { allGaps = !allGaps; ed.render(); } }, allGaps ? 'Common only' : 'Show rare too')
        : null);
    return { head, box };
  }

  function renderBookGaps() {
    const all = bookGaps();
    const { head, box } = gapList(all, {
      empty: all.length
        ? { title: 'No common gaps', text: 'Every common reply in the opening book has an answer. Rarer replies are still listed under "Show rare too".' }
        : { title: 'No gaps found', text: 'The opening book has no replies you are missing here.' },
      tags: (g) => (g.type === 'unanswered' ? h('span.gap-tag', 'no answer') : h('span.gap-share', plural(g.lines, 'line'))),
      detail: (g) => (g.sans.length ? h('div.gap-line', `after ${formatLine(g.sans)}`) : null),
    });
    return [head, box];
  }

  function renderGameGaps() {
    const sc = gameScan();
    const r = sc.result;
    const running = !r || (!r.done && !r.error && !r.aborted);
    const all = r ? r.gaps : [];
    const side = sideName(ed.color());
    const { head, box } = gapList(all, {
      empty: running
        ? { title: 'Checking your lines…', text: 'Looking up each position where your opponent moves, most frequent first.' }
        : all.length
          ? { title: 'No common gaps', text: `Every reply played in at least ${state.settings.gapShare ?? 5}% of games has an answer. Rarer ones are under "Show rare too".` }
          : { title: 'No gaps found', text: 'Every reply in the game data has an answer in your repertoire.' },
      tags: (g) => [
        g.type === 'unanswered' ? h('span.gap-tag', 'no answer') : null,
        h('span.gap-weight', {
          title: g.weight === null ? 'In a line too rare to check' : `You would meet this in about ${percent(g.weight)} of your games as ${side}`,
        }, g.weight === null ? 'rare' : percent(g.weight)),
      ],
      detail: (g) => h('div.gap-line',
        (g.sans.length ? `after ${formatLine(g.sans)} · ` : '') + (g.share ? `played in ${percent(g.share)} of games here` : 'not in the game data')),
    });

    const positions = plural(r ? r.checked : 0, 'position');
    const status = running
      ? h('div.scan-status', h('span.scan-dot'), `Checking… ${positions} so far`,
        h('button.btn.ghost.small', { onclick: stop }, 'Stop'))
      : r.error
        ? h('div.scan-status.bad', h('span', `Stopped: ${r.error.message}`), h('button.btn.ghost.small', { onclick: restart }, 'Try again'))
        : r.aborted
          ? h('div.scan-status', h('span', `Stopped after ${positions}`), h('button.btn.ghost.small', { onclick: restart }, 'Continue'))
          : h('div.scan-status', h('span', `${positions} checked · ${describeExplorer(state.settings)}`));
    return [head, status, box];
  }

  const render = () => (lichessAuth() ? renderGameGaps() : renderBookGaps());

  function footnote() {
    if (!lichessAuth()) {
      return h('div.footnote', 'Opponent moves you have no answer to. The count is how many named opening-book lines follow that move: a rough guide, not game statistics. Connect Lichess in Settings to rank gaps by how often they are played.');
    }
    return h('div.footnote', `Ranked by how often you would meet each move: the share of your games as ${sideName(ed.color())} that reach the position, times how often the move is played there. Lines reached in under ${state.settings.gapReach ?? 1}% of your games are not checked.`);
  }

  return { render, footnote, restart, stop };
}
