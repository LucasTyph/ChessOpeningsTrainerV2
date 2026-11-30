// Numbers for the Stats screen. Days are the app's day numbers (see store.today()).

const KINDS = ['n', 'lr', 'lw', 'rr', 'rw'];

/** Map day -> { n, lr, lw, rr, rw, total }, all devices added up. */
export function dayTotals(history = {}) {
  const out = new Map();
  for (const [day, devices] of Object.entries(history)) {
    const t = { n: 0, lr: 0, lw: 0, rr: 0, rw: 0, total: 0 };
    for (const counts of Object.values(devices || {})) {
      for (const k of KINDS) t[k] += Number(counts?.[k]) || 0;
    }
    t.total = t.n + t.lr + t.lw + t.rr + t.rw;
    if (t.total) out.set(Number(day), t);
  }
  return out;
}

/**
 * Days in a row with any training. The current streak still counts when
 * today has nothing yet but yesterday had.
 */
export function streaks(totals, today) {
  const active = (d) => (totals.get(d)?.total || 0) > 0;
  let current = 0;
  let d = active(today) ? today : today - 1;
  while (active(d)) { current++; d--; }
  let best = 0;
  let run = 0;
  let prev = null;
  for (const day of [...totals.keys()].sort((a, b) => a - b)) {
    if (!active(day)) continue;
    run = prev !== null && day === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return { current, best: Math.max(best, current) };
}

/** Monday = 0 … Sunday = 6. Day 0 (1 Jan 1970) was a Thursday. */
export const weekday = (day) => (((day + 3) % 7) + 7) % 7;

/**
 * Calendar grid: `weeks` columns of 7 days (Monday first), the last column
 * holding today. Cells after today are null.
 * Returns { columns: [[{ day, total, level } | null]], max }; level 0–5.
 */
export function calendar(totals, today, weeks = 26) {
  const firstMonday = today - weekday(today) - 7 * (weeks - 1);
  let max = 0;
  for (let d = firstMonday; d <= today; d++) max = Math.max(max, totals.get(d)?.total || 0);
  const columns = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const day = firstMonday + w * 7 + i;
      if (day > today) { col.push(null); continue; }
      const total = totals.get(day)?.total || 0;
      col.push({ day, total, level: total && max ? Math.max(1, Math.ceil((total / max) * 5)) : 0 });
    }
    columns.push(col);
  }
  return { columns, max };
}

/**
 * Right first time per week, for learning answers and reviews:
 * [{ start (Monday's day number), learn: { right, total }, review: { right, total } }], oldest first.
 */
export function weeklyAccuracy(totals, today, weeks = 12) {
  const thisMonday = today - weekday(today);
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = thisMonday - 7 * w;
    const row = { start, learn: { right: 0, total: 0 }, review: { right: 0, total: 0 } };
    for (let d = start; d < start + 7; d++) {
      const t = totals.get(d);
      if (!t) continue;
      row.learn.right += t.lr;
      row.learn.total += t.lr + t.lw;
      row.review.right += t.rr;
      row.review.total += t.rr + t.rw;
    }
    out.push(row);
  }
  return out;
}

/** Moves due on each of the next `days` days; overdue moves count on today. */
export function forecast(srs = {}, today, days = 30) {
  const out = new Array(days).fill(0);
  for (const s of Object.values(srs)) {
    if (!s || typeof s.due !== 'number') continue;
    const i = Math.max(0, s.due - today);
    if (i < days) out[i]++;
  }
  return out;
}

/** { white: { new, learn, young, mature }, black: {…} } for the cards in the deck. */
export function progressByColor(cards, stateOf) {
  const out = {};
  for (const color of ['white', 'black']) out[color] = { new: 0, learn: 0, young: 0, mature: 0 };
  for (const card of cards) out[card.color][stateOf(card.key)]++;
  return out;
}

/** Cards with the most lapses (forgotten after being learned), most first. */
export function mostMissed(srs = {}, cards = [], n = 10) {
  const byKey = new Map(cards.map((c) => [c.key, c]));
  return Object.entries(srs)
    .filter(([key, s]) => s && s.lapses > 0 && byKey.has(key))
    .sort((a, b) => b[1].lapses - a[1].lapses || (a[1].ease || 0) - (b[1].ease || 0))
    .slice(0, n)
    .map(([key, s]) => ({ card: byKey.get(key), lapses: s.lapses }));
}
