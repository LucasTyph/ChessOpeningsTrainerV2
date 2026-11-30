// Moves for a position, for the Explore tab: Lichess game data when an
// account is connected, otherwise the built-in opening book, merged with the
// moves already in the repertoire tree.

import { lookup } from './openings.js';
import { lichessAuth, explore, describeExplorer } from './lichess.js';

/**
 * Known moves for a position:
 * { source: 'games' | 'book', label, total, moves: [{ san, n, white?, draws?, black? }], note }
 * Most common first. For games `n` is a game count, for the book the number
 * of named lines that continue with the move. `note` explains a fallback.
 */
export async function knownMoves(fen, settings = {}) {
  let note = null;
  if (lichessAuth()) {
    try {
      const data = await explore(fen, settings);
      return { source: 'games', label: describeExplorer(settings), total: data.total, moves: data.moves, opening: data.opening, note: null };
    } catch (e) {
      note = `${e.message}. Showing the opening book instead.`;
    }
  }
  const entry = lookup(fen);
  const moves = entry ? [...entry.moves].sort((a, b) => b.n - a.n) : [];
  return { source: 'book', label: 'Built-in opening book', total: moves.reduce((s, m) => s + m.n, 0), moves, note };
}

/**
 * Rows for the Explore list.
 * `known`: [{ san, n, ... }]; `children`: the tree nodes after this position;
 * `total`: what shares are measured against (defaults to the sum of `known`).
 * Returns [{ san, n, share, node, main, white, draws, black }]: known moves in
 * order, then repertoire moves the source does not know.
 */
export function exploreRows(known, children, total = null) {
  const sum = total || known.reduce((s, m) => s + m.n, 0);
  const rows = known.map((m) => ({ ...m, share: sum ? m.n / sum : 0 }));
  for (const child of children) {
    if (!rows.some((r) => r.san === child.san)) rows.push({ san: child.san, n: 0, share: 0 });
  }
  for (const row of rows) {
    row.node = children.find((c) => c.san === row.san) || null;
    row.main = !!row.node && children[0] === row.node;
  }
  return rows;
}

/** 1234567 -> "1.2M", 45210 -> "45k". */
export function compact(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
