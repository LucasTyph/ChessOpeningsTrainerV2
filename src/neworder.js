// The order new moves are introduced in, from game data.
//
// The chance of meeting one of your moves is worked out as for the gap scan
// (gaps-games.js): your own moves are certain, and at the opponent's turn
// each reply has its share of the games played there. A move is "common"
// when that chance is at least the cutoff in Settings (1 in 100 games by
// default), or when its line ends in checkmate, so traps are taught to the mate.
//
// New moves come line by line, most common line first: a line is followed
// down its most common branch until it turns uncommon, then the next most
// common line starts. Only when every common move has been started do the
// uncommon ones come, in the same way, each line to its end.
//
// Without a Lichess account there is no game data, and new moves come in the
// order of the repertoire itself.

import { state } from './store.js';
import { lichessAuth, explore, describeExplorer } from './lichess.js';
import { emitter } from './util.js';

const RETRY_MS = 60000; // after an error, wait this long before asking Lichess again
const EMIT_MS = 1500; // tell listeners about new data at most this often

/**
 * Order the cards (see srs.getDeck) for introduction.
 * share(posKey, san) -> the opponent move's share of the games at that
 * position, or undefined when there is no data for the position.
 * Returns { order: [card], common: Set of card keys }.
 */
export function orderNew(cards, share, cutoff) {
  const info = cards.map((card, i) => {
    let known = 0; // chance over a path whose shares are all known
    let guess = 0; // the same, counting unknown shares as certain (for ordering)
    for (const path of card.paths) {
      let p = 1;
      let g = 1;
      let sure = true;
      for (const o of path) {
        const s = share(o.key, o.san);
        if (s === undefined) sure = false;
        else { p *= s; g *= s; }
      }
      if (sure) known = Math.max(known, p);
      guess = Math.max(guess, g);
    }
    return { card, i, guess, common: card.mate || known >= cutoff };
  });
  const byKey = new Map(info.map((x) => [x.card.key, x]));
  const better = (a, b) => b.guess - a.guess || a.i - b.i;

  const order = [];
  const done = new Set();
  for (const phase of [true, false]) {
    const pool = info.filter((x) => x.common === phase).sort(better);
    for (const start of pool) {
      // Follow this line down its most common branch while it stays in the phase.
      let cur = done.has(start.card.key) ? null : start;
      while (cur) {
        done.add(cur.card.key);
        order.push(cur.card);
        let next = null;
        for (const key of cur.card.next) {
          const x = byKey.get(key);
          if (x && x.common === phase && !done.has(key) && (!next || better(x, next) < 0)) next = x;
        }
        cur = next;
      }
    }
  }
  return { order, common: new Set(info.filter((x) => x.common).map((x) => x.card.key)) };
}

// ---------- game data, gathered in the background ----------

let shares = new Map(); // position key -> Map(san -> share)
let dataKey = ''; // the account and database settings the shares are for
let job = null; // { key, running, failedAt }
let version = 0;
let emittedAt = 0;
let emitTimer = null;

const changes = emitter();
/** fn() runs when more game data has arrived (at most every few seconds). */
export const onNewOrderChange = changes.on;
export const getFreqVersion = () => version;
export const hasFreqData = () => shares.size > 0;

/** The share of the games at the position in which the opponent plays `san`; undefined if unknown. */
export function shareOf(posKey, san) {
  const m = shares.get(posKey);
  return m ? m.get(san) || 0 : undefined;
}

let getMoves = (fen) => explore(fen, state.settings);
let account = () => lichessAuth();
/** Tests replace the explorer and the account. */
export function _setTesting({ moves, auth } = {}) {
  if (moves) getMoves = moves;
  if (auth) account = auth;
  shares = new Map();
  dataKey = '';
  job = null;
}

function changed(final = false) {
  version++;
  clearTimeout(emitTimer);
  const wait = final ? 0 : Math.max(0, emittedAt + EMIT_MS - Date.now());
  emitTimer = setTimeout(() => { emittedAt = Date.now(); changes.emit(); }, wait);
}

/**
 * Make sure game data is being gathered for this deck (srs.getDeck) and the
 * current settings. Cheap to call often. Returns the running job's promise,
 * or null when there is nothing to do.
 */
export function ensureFrequencies(deck, treeVersion) {
  const auth = account();
  if (!auth) {
    if (shares.size) { shares = new Map(); dataKey = ''; job = null; changed(true); }
    return null;
  }
  const settingsKey = `${auth.user}|${describeExplorer(state.settings)}`;
  if (settingsKey !== dataKey) {
    if (shares.size) changed(true);
    shares = new Map();
    dataKey = settingsKey;
    job = null;
  }
  const cutoff = (state.settings.newCutoff ?? 1) / 100;
  const key = `${settingsKey}|${treeVersion}|${cutoff}`;
  if (job && job.key === key && (job.running || !job.failedAt || Date.now() - job.failedAt < RETRY_MS)) return null;
  const my = { key, running: true, failedAt: 0 };
  job = my;
  my.promise = gather(deck, cutoff, my);
  return my.promise;
}

/**
 * Ask for the positions where the opponent is to move, most likely first,
 * down to the cutoff: below it nothing is common, whatever the shares.
 */
async function gather(deck, floor, my) {
  const asked = new Set();
  for (;;) {
    if (job !== my) return;
    let best = null;
    for (const card of deck.cards) {
      for (const path of card.paths) {
        let p = 1;
        for (const o of path) {
          if (p < floor) break;
          const m = shares.get(o.key);
          if (!m) {
            if (!asked.has(o.key) && (!best || p > best.p)) best = { o, p };
            break;
          }
          p *= m.get(o.san) || 0;
        }
      }
    }
    if (!best) break;
    asked.add(best.o.key);
    let data;
    try {
      data = await getMoves(best.o.fen);
    } catch {
      if (job === my) { my.running = false; my.failedAt = Date.now(); }
      return;
    }
    if (job !== my) return;
    const total = data.total || data.moves.reduce((s, m) => s + m.n, 0);
    shares.set(best.o.key, new Map(data.moves.map((m) => [m.san, total ? m.n / total : 0])));
    changed();
  }
  my.running = false;
  changed(true);
}
