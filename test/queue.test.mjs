// The order of cards in a session. Run: node test/queue.test.mjs
import assert from 'node:assert/strict';
import { arrange, insertLater, leadsTo } from '../src/queue.js';

// A card from the moves up to and including yours; the colour is whose move is last.
const card = (line) => {
  const sans = line.split(' ');
  return { color: sans.length % 2 ? 'white' : 'black', path: sans.slice(0, -1), san: sans.at(-1) };
};
const names = (cards) => cards.map((c) => [...c.path, c.san].join(' '));
const reverse = (list) => list.slice().reverse(); // stands in for the shuffle

const ruy = ['e4', 'e4 e5 Nf3', 'e4 e5 Nf3 Nc6 Bb5', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'].map(card);
const sicilian = ['e4 c5 Nf3', 'e4 c5 Nf3 d6 d4'].map(card);
const french = ['e4 e6', 'e4 e6 d4 d5'].map(card); // as Black
const caro = ['d4 d5', 'd4 d5 c4 c6', 'd4 d5 c4 c6 Nc3 Nf6'].map(card); // as Black

assert.ok(leadsTo(ruy[0], ruy[3]) && leadsTo(ruy[0], sicilian[1]));
assert.ok(!leadsTo(ruy[1], sicilian[1]) && !leadsTo(ruy[3], ruy[0]) && !leadsTo(ruy[0], ruy[0]));
assert.ok(!leadsTo(ruy[0], french[0]), 'the other colour is another line');

// Reviews given in any order come line by line, each line in the order it is played.
let q = arrange({ learning: [], reviews: [ruy[3], sicilian[1], ruy[1], caro[2], sicilian[0], ruy[2], caro[0]], fresh: [] }, (l) => l);
assert.deepEqual(names(q), names([ruy[1], ruy[2], ruy[3], sicilian[0], sicilian[1], caro[0], caro[2]]));

// Branches of one line follow each other, after the moves they share.
q = arrange({ learning: [], reviews: [...reverse(sicilian), ...reverse(ruy)], fresh: [] }, (l) => l);
assert.deepEqual(names(q), names([ruy[0], ...sicilian, ...ruy.slice(1)]));

// New moves carry on from the reviews before them; White and Black are not mixed within a line.
q = arrange({ learning: [], reviews: [ruy[0], ruy[1]], fresh: [ruy[2], caro[0], ruy[3], caro[1]] }, reverse);
assert.deepEqual(names(q), names([...ruy, caro[0], caro[1]]));

// Lines still being learned come first.
q = arrange({ learning: [caro[1]], reviews: [ruy[1], french[0]], fresh: [] }, (l) => l);
assert.equal(q[0], caro[1]);

// Repeats: every line is gone through in order, and other lines come before its repeats.
function play(queue, times) {
  const left = new Map(queue.map((c) => [c, times]));
  const asked = [];
  while (queue.length) {
    const c = queue.shift();
    asked.push(c);
    left.set(c, left.get(c) - 1);
    if (left.get(c)) insertLater(queue, c);
  }
  return asked;
}
let asked = play([...ruy, ...caro], 2);
assert.deepEqual(names(asked), names([...ruy, ...caro, ...ruy, ...caro]));
asked = play([...ruy, ...caro], 3);
assert.deepEqual(names(asked), names([...ruy, ...caro, ...ruy, ...caro, ...ruy, ...caro]));
// With many other moves waiting, a repeat comes after a few of them, not after all.
const others = ['c4 c5', 'f4 d5', 'b3 e5', 'g3 d5', 'b4 e5', 'a3 e5', 'h3 d5', 'Nc3 d5'].map(card);
const waiting = [ruy[1], ruy[2], ...others]; // ruy[0] was just asked
insertLater(waiting, ruy[0]);
assert.equal(waiting.indexOf(ruy[0]), 7, 'the rest of its line, then 5 other moves');
// Nothing else to ask: the line again, in order.
assert.deepEqual(names(play([...ruy], 2)), names([...ruy, ...ruy]));

// Never in the middle of another line, even when it is longer than the gap.
const queue = [...ruy];
insertLater(queue, caro[0], 2);
assert.deepEqual(queue, [...ruy, caro[0]]);
// Back into its own place when the rest of its line is still to come.
const own = [caro[0], caro[1], french[0], ruy[0], ruy[1], ruy[3]];
insertLater(own, ruy[2], 3);
assert.equal(own.indexOf(ruy[2]), 5);
// An empty queue: straight away.
const empty = [];
insertLater(empty, ruy[0], 3);
assert.deepEqual(empty, [ruy[0]]);

console.log('ok - session order');
