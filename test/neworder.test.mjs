// The order new moves are introduced in. Run: node test/neworder.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };

const { Chess } = await import('chess.js');
const { state, touchTrees, getTreeVersion } = await import('../src/store.js');
const { importPgn } = await import('../src/pgn.js');
const { fenKey } = await import('../src/openings.js');
const { getDeck, getToday, newMoveOrder } = await import('../src/srs.js');
const { ensureFrequencies, _setTesting } = await import('../src/neworder.js');

// A White repertoire: the Ruy Lopez, the Open Sicilian, the French, a rare
// 1...b6 line and a rare trap (Legal's mate) after 2...d6.
importPgn(`1. e4 e5 (1... c5 2. Nf3 d6 3. d4) (1... e6 2. d4 d5 3. Nc3) (1... b6 2. d4 Bb7 3. Bd3)
2. Nf3 Nc6 (2... d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#) 3. Bb5 a6 4. Ba4 *`, state.trees.white);
touchTrees();
state.settings.newPerDay = 100;

// Games played in each position, by the moves leading to it.
const games = {
  'e4': { e5: 50, c5: 30, e6: 10, d5: 9.5, b6: 0.5 },
  'e4 e5 Nf3': { Nc6: 80, Nf6: 15, d6: 5 },
  'e4 e5 Nf3 Nc6 Bb5': { a6: 70, Nf6: 30 },
  'e4 c5 Nf3': { d6: 60, Nc6: 40 },
  'e4 e6 d4': { d5: 90, c5: 10 },
  'e4 e5 Nf3 d6 Bc4': { Nc6: 80, Bg4: 20 },
};
const byFen = new Map();
for (const [line, moves] of Object.entries(games)) {
  const chess = new Chess();
  for (const san of line.split(' ')) chess.move(san);
  const list = Object.entries(moves).map(([san, n]) => ({ san, n }));
  byFen.set(fenKey(chess.fen()), { total: list.reduce((s, m) => s + m.n, 0), moves: list });
}
const asked = [];
const moves = async (fen) => {
  asked.push(fenKey(fen));
  return byFen.get(fenKey(fen)) || { total: 0, moves: [] };
};

// Without a Lichess account: the order of the repertoire.
_setTesting({ moves, auth: () => null });
let t = getToday();
assert.deepEqual(t.fresh.map((c) => c.san), getDeck().cards.map((c) => c.san));
assert.equal(t.unseenCommon, null);

// With game data.
_setTesting({ moves, auth: () => ({ user: 'tester' }) });
await ensureFrequencies(getDeck(), getTreeVersion());
// Only positions reached in at least 1% of games are asked about.
assert.equal(asked.length, Object.keys(games).length);
assert.ok(asked.every((k) => [...byFen.keys()].includes(k)));

t = getToday();
const label = (c) => `${c.path.length / 2 + 1}.${c.san}`;
assert.deepEqual(t.fresh.map(label), [
  // the Ruy Lopez: the most common line, to its end
  '1.e4', '2.Nf3', '3.Bb5', '4.Ba4',
  // the Open Sicilian (30% of games), then the French (10%)
  '2.Nf3', '3.d4', '2.d4', '3.Nc3',
  // 2...d6 (2.5%) is common; the trap after it is rare (0.5%) but ends in mate
  '3.Bc4', '4.Nc3', '5.Nxe5', '6.Bxf7+', '7.Nd5#',
  // 1...b6 (0.5%) only once every common move has been started
  '2.d4', '3.Bd3',
]);
assert.equal(t.unseenCommon, 13);

// Started moves drop out; the rest keep their order.
for (const c of t.fresh.slice(0, 4)) state.srs[c.key] = { s: 'review', streak: 0, ease: 2.5, ivl: 3, due: 99999, lapses: 0 };
t = getToday();
assert.deepEqual(t.fresh.slice(0, 2).map(label), ['2.Nf3', '3.d4']);
assert.equal(t.unseenCommon, 9);

// A higher cutoff: the French (10%, then 9%) is no longer common at 10%.
state.settings.newCutoff = 10;
await ensureFrequencies(getDeck(), getTreeVersion());
const { order, common } = newMoveOrder();
assert.ok(!common.has(order.find((c) => c.san === 'Nc3' && c.path.length === 4).key));
t = getToday();
assert.deepEqual(t.fresh.map(label).slice(0, 4), ['2.Nf3', '3.d4', '2.d4', '3.Bc4']);

console.log('ok - new move order');
