// Statistics. Run: node test/stats.test.mjs
import assert from 'node:assert/strict';
import { dayTotals, streaks, weekday, calendar, weeklyAccuracy, forecast, progressByColor, mostMissed } from '../src/stats.js';

// Day 20409 is a Monday (2025-11-17).
const MON = 20409;
assert.equal(weekday(MON), 0);
assert.equal(weekday(0), 3, '1 Jan 1970 was a Thursday');
assert.equal(weekday(MON + 6), 6);

const history = {
  [MON]: { phone: { rr: 5, rw: 1 }, pc: { lr: 2, lw: 2, n: 3 } },
  [MON + 1]: { pc: { rr: 2 } },
  [MON + 2]: { phone: { rr: 0 } }, // nothing really
  [MON + 4]: { pc: { rr: 4, rw: 0 } },
  [MON + 5]: { pc: { rr: 1 } },
  [MON + 6]: { phone: { lr: 3 } },
};
const totals = dayTotals(history);
assert.deepEqual(totals.get(MON), { n: 3, lr: 2, lw: 2, rr: 5, rw: 1, total: 13 });
assert.ok(!totals.has(MON + 2), 'days with zero answers are left out');

// ---------- streaks ----------
assert.deepEqual(streaks(totals, MON + 6), { current: 3, best: 3 });
assert.deepEqual(streaks(totals, MON + 7), { current: 3, best: 3 }, 'today not trained yet: yesterday still counts');
assert.deepEqual(streaks(totals, MON + 8), { current: 0, best: 3 });
assert.deepEqual(streaks(new Map(), MON), { current: 0, best: 0 });

// ---------- calendar ----------
const cal = calendar(totals, MON + 2, 2);
assert.equal(cal.columns.length, 2);
assert.equal(cal.columns[1][0].day, MON);
assert.equal(cal.columns[1][2].day, MON + 2);
assert.equal(cal.columns[1][3], null, 'days after today are empty');
assert.equal(cal.columns[0][0].day, MON - 7);
assert.equal(cal.max, 13);
assert.equal(cal.columns[1][0].level, 5);
assert.equal(cal.columns[1][1].level, 1, '2 of 13 is the lowest shade, not none');
assert.equal(cal.columns[1][2].level, 0);

// ---------- weekly accuracy ----------
const acc = weeklyAccuracy(totals, MON + 6, 2);
assert.equal(acc.length, 2);
assert.equal(acc[1].start, MON);
assert.deepEqual(acc[1].learn, { right: 5, total: 7 });
assert.deepEqual(acc[1].review, { right: 12, total: 13 });
assert.deepEqual(acc[0].review, { right: 0, total: 0 });

// ---------- forecast ----------
const srs = {
  a: { s: 'review', due: MON - 3, lapses: 0 },
  b: { s: 'review', due: MON, lapses: 2, ease: 2.1 },
  c: { s: 'learn', due: MON, lapses: 2, ease: 1.9 },
  d: { s: 'review', due: MON + 5, lapses: 1 },
  e: { s: 'review', due: MON + 40, lapses: 0 },
};
assert.deepEqual(forecast(srs, MON, 7), [3, 0, 0, 0, 0, 1, 0]);

// ---------- progress and most missed ----------
const cards = [
  { key: 'a', color: 'white' }, { key: 'b', color: 'white' }, { key: 'c', color: 'black' },
  { key: 'd', color: 'black' }, { key: 'x', color: 'white' },
];
const st = { a: 'mature', b: 'young', c: 'learn', d: 'young', x: 'new' };
assert.deepEqual(progressByColor(cards, (k) => st[k]), {
  white: { new: 1, learn: 0, young: 1, mature: 1 },
  black: { new: 0, learn: 1, young: 1, mature: 0 },
});
assert.deepEqual(mostMissed(srs, cards).map((m) => [m.card.key, m.lapses]), [['c', 2], ['b', 2], ['d', 1]],
  'most lapses first; on a tie the harder card (lower ease) first');
assert.deepEqual(mostMissed({ gone: { lapses: 9 } }, cards), [], 'cards no longer in the repertoire are left out');

console.log('ok — stats');
