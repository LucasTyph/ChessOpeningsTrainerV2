// Gaps weighted by how often you would meet them, from game data.
//
// The repertoire is walked from the start, most likely positions first. Your
// own moves are certain; at the opponent's turn each move has its share of
// the games played there. The chance of reaching a position is the product
// of the opponent shares on the way, and a gap's weight is that chance times
// the share of the move you have no answer to: the fraction of your games
// with this colour in which you would face it.

import { Chess } from 'chess.js';
import { lookup, fenKey } from './openings.js';

const DROP_BELOW = 0.0005; // book replies this rare (0.05% of games) are not listed at all

/**
 * scanGaps(tree, color, options) -> Promise<result>
 * options: getMoves(fen) -> { total, moves: [{ san, n }] } (may throw),
 *          minReach (skip positions reached less often, default 0.01),
 *          minShare (a reply counts as common from this share, default 0.05),
 *          onUpdate(result) after each position, signal (AbortSignal).
 * result: { gaps, checked, pending, done, aborted, error }
 * gap: { type: 'missing' | 'unanswered', nodes, sans, san, name, share, weight, common }
 *      weight is null for unanswered moves in lines too rare to check.
 */
export async function scanGaps(tree, color, { getMoves, minReach = 0.01, minShare = 0.05, onUpdate, signal } = {}) {
  const gaps = new Map(); // position + move -> gap
  const queue = [{ node: tree, nodes: [], sans: [], p: 1 }];
  let checked = 0;

  const result = (extra = {}) => ({
    gaps: [...gaps.values()].sort(byWeight),
    checked, pending: queue.length, done: false, aborted: false, error: null, ...extra,
  });

  const addGap = (type, item, chess, san, share, weight) => {
    if (type === 'missing' && weight < DROP_BELOW) return;
    const key = `${fenKey(chess.fen())}|${san}`;
    const known = gaps.get(key);
    if (known) {
      // Reached again by another move order: the chances add up.
      if (known.weight !== null && weight !== null) known.weight += weight;
      return;
    }
    let name = null;
    try { chess.move(san); name = lookup(chess.fen())?.name || null; chess.undo(); } catch { return; }
    gaps.set(key, {
      type, nodes: item.nodes, sans: item.sans, san, name, share, weight,
      common: type === 'unanswered' || share >= minShare,
    });
  };

  const push = (item, child, p) => queue.push({ node: child, nodes: [...item.nodes, child], sans: [...item.sans, child.san], p });

  while (queue.length) {
    if (signal?.aborted) return result({ aborted: true });
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].p > queue[best].p) best = i;
    const item = queue.splice(best, 1)[0];

    const chess = new Chess();
    try { for (const san of item.sans) chess.move(san); } catch { continue; }
    const oppToMove = (chess.turn() === 'w') !== (color === 'white');

    if (!oppToMove) {
      // Your move: you play your prepared move(s), so the chance carries over.
      for (const child of item.node.children) push(item, child, item.p);
      continue;
    }

    if (item.p < minReach) {
      // Too rare to ask about; still report opponent moves you left without an answer.
      for (const child of item.node.children) {
        if (child.children.length) push(item, child, item.p);
        else addGap('unanswered', item, chess, child.san, 0, null);
      }
      continue;
    }

    let data;
    try {
      data = await getMoves(chess.fen());
    } catch (error) {
      return result({ error });
    }
    if (signal?.aborted) return result({ aborted: true });
    checked++;

    const total = data.total || data.moves.reduce((s, m) => s + m.n, 0);
    for (const m of data.moves) {
      const share = total ? m.n / total : 0;
      const weight = item.p * share;
      const child = item.node.children.find((c) => c.san === m.san);
      if (!child) addGap('missing', item, chess, m.san, share, weight);
      else if (child.children.length) push(item, child, weight);
      else addGap('unanswered', item, chess, m.san, share, weight);
    }
    // Opponent moves in your tree that the games never show.
    for (const child of item.node.children) {
      if (data.moves.some((m) => m.san === child.san)) continue;
      if (child.children.length) push(item, child, 0);
      else addGap('unanswered', item, chess, child.san, 0, 0);
    }
    onUpdate?.(result());
  }
  return result({ done: true });
}

function byWeight(a, b) {
  const wa = a.weight ?? -1;
  const wb = b.weight ?? -1;
  return wb - wa || (a.type === 'unanswered' ? -1 : 0) - (b.type === 'unanswered' ? -1 : 0) || a.sans.length - b.sans.length;
}

/** 0.0312 -> "3.1%", 0.123 -> "12%", 0.0004 -> "0.04%". */
export function percent(x) {
  const v = x * 100;
  if (v >= 10) return `${Math.round(v)}%`;
  if (v >= 1) return `${v.toFixed(1).replace(/\.0$/, '')}%`;
  if (v >= 0.01) return `${v.toFixed(2).replace(/0$/, '')}%`;
  return '<0.01%';
}
