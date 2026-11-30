// Checks of the sync merge. Run: node test/merge.test.mjs
import assert from 'node:assert/strict';
import { snapshot, stampChanges, merge, stable } from '../src/merge.js';
import { importPgn } from '../src/pgn.js';

const blank = () => ({
  version: 2,
  trees: { white: { children: [] }, black: { children: [] } },
  srs: {},
  settings: { newPerDay: 10 },
  daily: { day: 100, newCount: 0, extra: 0 },
  lastLine: '',
  meta: { t: {}, dead: {} },
  history: {},
});
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Make a change to `s` at time `at`, recording it the way store.save() does. */
function edit(s, at, fn) {
  const before = snapshot(s);
  fn(s);
  stampChanges(s.meta, before, snapshot(s), at);
  return s;
}
const lines = (s, color = 'white') => {
  const out = [];
  const walk = (n, p) => {
    if (!n.children.length && p.length) out.push(p.join(' '));
    for (const c of n.children) walk(c, [...p, c.san]);
  };
  walk(s.trees[color], []);
  return out.sort();
};
const find = (s, sans, color = 'white') => sans.reduce((n, san) => n && n.children.find((c) => c.san === san), s.trees[color]);

// A shared starting point, as if both devices had synced once.
const start = edit(blank(), 10, (s) => {
  importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) *', s.trees.white);
  s.srs['k1'] = { s: 'review', ivl: 3, due: 103 };
  s.srs['k2'] = { s: 'learn', streak: 1, due: 100 };
});

// --- nothing changed: merge is a no-op ---
assert.equal(stable(merge(clone(start), clone(start))), stable(start));

// --- added on each side: union ---
let a = edit(clone(start), 20, (s) => { find(s, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']).children.push({ san: 'Bc5', children: [] }); });
let b = edit(clone(start), 21, (s) => { find(s, ['e4']).children.push({ san: 'c5', children: [] }); });
let m = merge(a, b);
assert.deepEqual(lines(m), ['e4 c5', 'e4 e5 Nf3 Nc6 Bb5 a6', 'e4 e5 Nf3 Nc6 Bc4 Bc5']);
assert.equal(stable(merge(b, a).trees), stable(m.trees), 'order of arguments does not matter for the trees');

// --- the same card reviewed on two devices: later review wins ---
a = edit(clone(start), 30, (s) => { s.srs.k1 = { s: 'review', ivl: 8, due: 111 }; });
b = edit(clone(start), 31, (s) => { s.srs.k1 = { s: 'learn', streak: 0, due: 104 }; });
assert.equal(merge(a, b).srs.k1.s, 'learn');
assert.equal(merge(b, a).srs.k1.s, 'learn');

// --- deleted on one side, untouched on the other: stays deleted ---
a = edit(clone(start), 40, (s) => { find(s, ['e4', 'e5', 'Nf3', 'Nc6']).children.splice(1, 1); });
m = merge(clone(start), a);
assert.deepEqual(lines(m), ['e4 e5 Nf3 Nc6 Bc4']);
assert.deepEqual(lines(merge(a, clone(start))), ['e4 e5 Nf3 Nc6 Bc4']);

// --- deleted on one side, extended later on the other: the newer work survives ---
b = edit(clone(start), 45, (s) => { find(s, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']).children.push({ san: 'Ba4', children: [] }); });
m = merge(a, b);
assert.ok(lines(m).includes('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'));

// --- deleted, then re-added later on another device ---
b = edit(clone(a), 50, (s) => { find(s, ['e4', 'e5', 'Nf3', 'Nc6']).children.push({ san: 'Bb5', children: [] }); });
m = merge(a, b);
assert.deepEqual(lines(m), ['e4 e5 Nf3 Nc6 Bb5', 'e4 e5 Nf3 Nc6 Bc4']);

// --- reset progress propagates ---
a = edit(clone(start), 60, (s) => { s.srs = {}; });
assert.deepEqual(merge(clone(start), a).srs, {});
// ...but a review made after the reset is kept
b = edit(clone(start), 61, (s) => { s.srs.k2 = { s: 'review', ivl: 1, due: 101 }; });
assert.deepEqual(Object.keys(merge(a, b).srs), ['k2']);

// --- make main and notes follow the newer change ---
a = edit(clone(start), 70, (s) => {
  const n = find(s, ['e4', 'e5', 'Nf3', 'Nc6']);
  n.children = [n.children[1], n.children[0]];
});
b = edit(clone(start), 71, (s) => { find(s, ['e4']).comment = 'best by test'; });
m = merge(a, b);
assert.equal(find(m, ['e4', 'e5', 'Nf3', 'Nc6']).children[0].san, 'Bb5');
assert.equal(find(m, ['e4']).comment, 'best by test');

// --- settings: newer wins; daily counters: larger count for the same day ---
a = edit(clone(start), 80, (s) => { s.settings.newPerDay = 5; s.daily.newCount = 3; });
b = edit(clone(start), 81, (s) => { s.settings.newPerDay = 20; s.daily.newCount = 7; });
m = merge(a, b);
assert.equal(m.settings.newPerDay, 20);
assert.equal(m.daily.newCount, 7);
b.daily = { day: 101, newCount: 1, extra: 0 };
assert.equal(merge(a, b).daily.day, 101, 'a later day replaces the old counters');

// --- merging is stable: merging the result again changes nothing ---
a = edit(clone(start), 90, (s) => { find(s, ['e4']).children.push({ san: 'e6', children: [] }); delete s.srs.k1; });
b = edit(clone(start), 91, (s) => { find(s, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']).comment = 'Italian'; s.srs.k3 = { s: 'learn' }; });
m = merge(a, b);
assert.equal(stable(merge(m, b)), stable(m));
assert.equal(stable(merge(m, a)), stable(m));
assert.equal(stable(merge(a, m)), stable({ ...m, lastLine: a.lastLine }));

// --- old (version 1) data without change times merges as a union ---
const v1a = clone(start); v1a.meta = { t: {}, dead: {} };
const v1b = blank(); delete v1b.meta;
importPgn('1. d4 d5 *', v1b.trees.white);
m = merge(v1a, v1b);
assert.ok(lines(m).includes('d4 d5') && lines(m).includes('e4 e5 Nf3 Nc6 Bc4'));

// --- inputs are not modified ---
const frozen = stable(start);
merge(start, b);
assert.equal(stable(start), frozen);

// --- no remote copy yet ---
assert.equal(stable(merge(start, null)), stable(start));

// --- answer history: per device, larger count wins, devices kept apart ---
a = clone(start);
b = clone(start);
a.history = { 100: { phone: { rr: 5, rw: 1 } }, 99: { phone: { n: 3 } } };
b.history = { 100: { phone: { rr: 3, rw: 2 }, pc: { rr: 10 } }, 101: { pc: { lr: 4 } } };
m = merge(a, b);
assert.deepEqual(m.history, { 99: { phone: { n: 3 } }, 100: { phone: { rr: 5, rw: 2 }, pc: { rr: 10 } }, 101: { pc: { lr: 4 } } });
assert.deepEqual(merge(m, b).history, m.history, 'merging again changes nothing');
assert.deepEqual(merge(clone(start), { ...clone(start), history: undefined }).history, {}, 'old data without history');

console.log('ok — merge');
