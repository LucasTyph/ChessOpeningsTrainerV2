// Moves for a position, for the Explore tab: what a source of known moves
// says (today the built-in opening book; later game data) merged with the
// moves already in the repertoire tree.

import { lookup } from './openings.js';

/**
 * Known moves for a position: { source, moves: [{ san, n }] }, most common
 * first. `n` is a count whose meaning depends on the source (book: named
 * lines that continue with the move). Async so other sources can plug in.
 */
export async function knownMoves(fen) {
  const entry = lookup(fen);
  return { source: 'book', moves: entry ? [...entry.moves].sort((a, b) => b.n - a.n) : [] };
}

/**
 * Rows for the Explore list.
 * `known`: [{ san, n }]; `children`: the tree nodes after this position.
 * Returns [{ san, n, share, node, main }]: known moves in order, then
 * repertoire moves the source does not know.
 */
export function exploreRows(known, children) {
  const total = known.reduce((s, m) => s + m.n, 0);
  const rows = known.map((m) => ({ san: m.san, n: m.n, share: total ? m.n / total : 0 }));
  for (const child of children) {
    if (!rows.some((r) => r.san === child.san)) rows.push({ san: child.san, n: 0, share: 0 });
  }
  for (const row of rows) {
    row.node = children.find((c) => c.san === row.san) || null;
    row.main = !!row.node && children[0] === row.node;
  }
  return rows;
}
