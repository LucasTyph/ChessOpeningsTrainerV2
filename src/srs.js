// Spaced repetition. One card = one of *your* moves in a given position.
// Card state lives in state.srs[key]:
//   { s: 'learn' | 'review', streak, ease, ivl (days), due (day number), lapses, intro? }
// A card with no entry is "new". `intro: 1` marks a move put into today's
// training without being shown yet (from Your games): it is still "new", and
// is shown with its arrow first.

import { Chess } from 'chess.js';
import { state, today, daily, getTreeVersion } from './store.js';
import { fenKey } from './openings.js';
import { orderNew, ensureFrequencies, shareOf, hasFreqData, getFreqVersion } from './neworder.js';

let cache = null;
let cacheVersion = -1;

/**
 * All cards derived from the two repertoire trees, in PGN order. Each card
 * also has `paths`: for every way the tree reaches it, the opponent moves
 * on the way ({ key, fen, san }); `next`: the keys of your moves that can
 * follow it; and `mate`: true when a line through it ends in checkmate.
 */
export function getDeck() {
  if (cache && cacheVersion === getTreeVersion()) return cache;
  const cards = [];
  const byKey = new Map();
  const alts = new Map(); // posKey -> Set of repertoire SANs there
  const keyOf = new Map(); // tree node (one of your moves) -> card key
  const lines = []; // every root-to-leaf line: { color, sans, steps: [{ ply, key, posKey }] }
  for (const color of ['white', 'black']) {
    const chess = new Chess();
    const path = [];
    const steps = [];
    const opps = [];
    const walk = (node) => {
      const mine = (chess.turn() === 'w') === (color === 'white');
      const fen = chess.fen();
      const posKey = mine ? `${color}|${fenKey(fen)}` : null;
      if (!node.children.length && steps.length) {
        lines.push({ color, sans: path.slice(), steps: steps.slice() });
        if (chess.isCheckmate()) for (const st of steps) byKey.get(st.key).mate = true;
      }
      for (const child of node.children) {
        if (mine) {
          if (!alts.has(posKey)) alts.set(posKey, new Set());
          alts.get(posKey).add(child.san);
          const key = `${posKey}|${child.san}`;
          keyOf.set(child, key);
          if (steps.length) byKey.get(steps[steps.length - 1].key).next.add(key);
          steps.push({ ply: path.length, key, posKey });
          let card = byKey.get(key);
          if (!card) {
            card = { key, color, posKey, san: child.san, path: path.slice(), comment: child.comment || '', paths: [], next: new Set(), mate: false };
            byKey.set(key, card);
            cards.push(card);
          } else if (!card.comment && child.comment) card.comment = child.comment;
          card.paths.push(opps.slice());
        } else opps.push({ key: fenKey(fen), fen, san: child.san });
        let ok = true;
        try { chess.move(child.san); } catch { ok = false; }
        if (ok) {
          path.push(child.san);
          walk(child);
          path.pop();
          chess.undo();
        }
        if (mine) steps.pop();
        else opps.pop();
      }
    };
    walk(state.trees[color]);
  }
  cache = { cards, alts, keyOf, lines };
  cacheVersion = getTreeVersion();
  return cache;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Alternate white and black new cards, keeping each colour's own order. */
function zipColors(cards) {
  const w = cards.filter((c) => c.color === 'white');
  const b = cards.filter((c) => c.color === 'black');
  const out = [];
  for (let i = 0; i < Math.max(w.length, b.length); i++) {
    if (i < w.length) out.push(w[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

let orderCache = null;

/**
 * The cards in the order new moves are introduced (see neworder.js), and
 * which of them are common; `common` is null without game data.
 */
export function newMoveOrder() {
  const deck = getDeck();
  ensureFrequencies(deck, getTreeVersion());
  const cutoff = (state.settings.newCutoff ?? 1) / 100;
  const key = `${getTreeVersion()}|${getFreqVersion()}|${cutoff}|${hasFreqData()}`;
  if (orderCache && orderCache.key === key) return orderCache;
  const res = hasFreqData() ? orderNew(deck.cards, shareOf, cutoff) : { order: deck.cards, common: null };
  orderCache = { key, ...res };
  return orderCache;
}

/** What is there to do today. */
export function getToday() {
  const { cards } = getDeck();
  const { order, common } = newMoveOrder();
  const t = today();
  const d = daily();
  const learning = [];
  const reviews = [];
  let nextDue = null;
  let nextDueCount = 0;
  for (const c of cards) {
    const s = state.srs[c.key];
    if (!s) continue;
    if (s.s === 'learn') learning.push(c);
    else if (s.due <= t) reviews.push(c);
    else if (nextDue === null || s.due < nextDue) { nextDue = s.due; nextDueCount = 1; }
    else if (s.due === nextDue) nextDueCount++;
  }
  const unseen = order.filter((c) => !state.srs[c.key]);
  // Common moves first (both colours), then the rest.
  const commonLeft = common ? unseen.filter((c) => common.has(c.key)) : null;
  const queue = common
    ? [...zipColors(commonLeft), ...zipColors(unseen.filter((c) => !common.has(c.key)))]
    : zipColors(unseen);
  const allowance = Math.max(0, state.settings.newPerDay + d.extra - d.newCount);
  const fresh = queue.slice(0, allowance);
  return {
    total: cards.length,
    learning, reviews, fresh,
    unseenTotal: unseen.length,
    unseenCommon: commonLeft ? commonLeft.length : null,
    nextDueIn: nextDue === null ? null : nextDue - t,
    nextDueCount,
  };
}

/** Build the session queue: learning first, then reviews (shuffled) with new moves spread through. */
export function buildQueue() {
  const { learning, reviews, fresh } = getToday();
  const rest = shuffle(reviews.slice());
  if (fresh.length) {
    const step = (rest.length + fresh.length) / fresh.length;
    fresh.forEach((c, i) => rest.splice(Math.min(rest.length, Math.round(i * step)), 0, c));
  }
  return [...shuffle(learning.slice()), ...rest];
}

export function allowMoreNew(n) {
  daily().extra += n;
}

/** Progress of one of your moves: 'new' | 'learn' | 'young' | 'mature'. */
export function moveState(key) {
  const s = state.srs[key];
  if (!s || s.intro) return 'new';
  if (s.s === 'learn') return 'learn';
  return s.ivl >= 21 ? 'mature' : 'young';
}

/**
 * Pick one line to play through in full: a random root-to-leaf line, cut off
 * before the first move you have not started learning. Avoids `avoid` (the
 * line played last time) when there is another choice. Returns null if no
 * line has at least two of your moves started (or one, if that is all there is).
 */
export function pickLine(avoid = '') {
  const { lines } = getDeck();
  const byText = new Map();
  for (const line of lines) {
    const known = [];
    for (const step of line.steps) {
      if (moveState(step.key) === 'new') break;
      known.push(step);
    }
    if (!known.length) continue;
    const sans = line.sans.slice(0, known[known.length - 1].ply + 1);
    const id = `${line.color}:${sans.join(' ')}`;
    if (!byText.has(id)) byText.set(id, { id, color: line.color, sans, steps: known });
  }
  // Drop lines that are just the opening moves of a longer candidate. Sorted,
  // any such longer line comes right after its prefix (space sorts first).
  const sorted = [...byText.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  let pool = sorted.filter((a, i) => !(sorted[i + 1] && sorted[i + 1].id.startsWith(a.id + ' ')));
  const long = pool.filter((l) => l.steps.length >= 2);
  if (long.length) pool = long;
  const fresh = pool.filter((l) => l.id !== avoid);
  if (fresh.length) pool = fresh;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

/** Where a card is in the session: 'new' | 'learn' | 'review' (young or mature). */
export function cardKind(card) {
  const stage = moveState(card.key);
  return stage === 'young' || stage === 'mature' ? 'review' : stage;
}

/**
 * First time a new move has been shown and played. With `{ shown: false }`
 * the move is only put into today's training, to be shown first then.
 */
export function introduce(card, { shown = true } = {}) {
  const had = state.srs[card.key];
  state.srs[card.key] = { s: 'learn', streak: 0, ease: 2.5, ivl: 0, due: today(), lapses: 0 };
  if (!shown) state.srs[card.key].intro = 1;
  if (!had) daily().newCount++;
}

const fuzz = (n) => (n < 4 ? n : Math.max(2, Math.round(n * (0.92 + Math.random() * 0.16))));

/**
 * Record an answer. Returns { again: boolean, ivl } — `again` means the card
 * must come back later in this session.
 */
export function grade(card, ok) {
  const s = state.srs[card.key];
  const t = today();
  const need = Math.max(1, state.settings.learnReps | 0);
  if (s.s === 'learn') {
    if (!ok) { s.streak = 0; return { again: true }; }
    s.streak++;
    if (s.streak < need) return { again: true };
    s.s = 'review';
    s.ivl = 1;
    s.due = t + 1;
    return { again: false, ivl: 1 };
  }
  if (ok) {
    // Grows from the planned interval, however late the answer: remembering a
    // move after a long break does not push it further out.
    s.ivl = fuzz(Math.max(s.ivl + 1, Math.round(s.ivl * s.ease)));
    s.due = t + s.ivl;
    return { again: false, ivl: s.ivl };
  }
  s.lapses++;
  s.ease = Math.max(1.3, s.ease - 0.2);
  s.s = 'learn';
  s.ivl = 0;
  s.streak = Math.max(0, need - 2); // relearning takes at most two correct answers
  return { again: true };
}
