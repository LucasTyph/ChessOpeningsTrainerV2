// Text shown on the screens: move labels, counts and percentages.

/** "3. Nf3" for White's move, "3… Nc6" for Black's; `ply` counts from 0. */
export const moveLabel = (san, ply) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'} ${san}`;

/** "1. e4 e5 2. Nf3" from a list of SANs. */
export function formatLine(sans) {
  return sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ');
}

/** "1 move", "1,250 moves". */
export const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/** 'white' -> 'White', 'black' -> 'Black'. */
export const sideName = (color) => (color === 'white' ? 'White' : 'Black');

/** How far along a move is in learning, by moveState() in srs.js. */
export const STAGE_LABELS = { new: 'New', learn: 'Learning', young: 'Young', mature: 'Mature' };

/** 0.0312 -> "3.1%", 0.123 -> "12%", 0.0004 -> "0.04%". */
export function percent(x) {
  const v = x * 100;
  if (v >= 10) return `${Math.round(v)}%`;
  if (v >= 1) return `${v.toFixed(1).replace(/\.0$/, '')}%`;
  if (v >= 0.01) return `${v.toFixed(2).replace(/0$/, '')}%`;
  return '<0.01%';
}

/** Like percent(), but at most one decimal, to fit the narrow Explore column: 0.0004 -> "0%". */
export function shortPercent(x) {
  const v = x * 100;
  return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')}%`;
}

/** 1234567 -> "1.2M", 45210 -> "45k". */
export function compact(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
