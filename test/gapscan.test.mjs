// Gap ranking from game data. Run: node test/gapscan.test.mjs
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { scanGaps } from '../src/gaps-games.js';
import { percent } from '../src/format.js';
import { importPgn } from '../src/pgn.js';
import { fenKey } from '../src/openings.js';

// Fake game data, by the moves leading to the position.
const DATA = {
  '': { e4: 45, d4: 40, Nf3: 10, c4: 5 },
  'e4': { e5: 50, c5: 30, e6: 10, c6: 8, d5: 2 },
  'e4 e5 Nf3': { Nc6: 80, d6: 15, Nf6: 5 },
  'e4 c5 Nf3': { d6: 40, Nc6: 30, e6: 30 },
  'e4 e5 Nf3 Nc6 Bb5': { a6: 70, Nf6: 30 },
  'e4 e6': { d4: 90, d3: 10 },
  'd4': { d5: 60, Nf6: 40 },
};
const byFen = new Map();
for (const [line, moves] of Object.entries(DATA)) {
  const chess = new Chess();
  for (const san of line.split(' ').filter(Boolean)) chess.move(san);
  byFen.set(fenKey(chess.fen()), moves);
}
const asked = [];
const getMoves = async (fen) => {
  asked.push(fenKey(fen));
  const moves = byFen.get(fenKey(fen)) || {};
  const list = Object.entries(moves).map(([san, n]) => ({ san, n }));
  return { total: list.reduce((s, m) => s + m.n, 0), moves: list };
};

const white = { children: [] };
importPgn('1. e4 e5 (1... c5 2. Nf3) (1... e6) 2. Nf3 Nc6 3. Bb5 *', white);

// ---------- ranking ----------
let res = await scanGaps(white, 'white', { getMoves, minReach: 0.01, minShare: 0.05 });
assert.equal(res.done, true);
const label = (g) => `${g.sans.join(' ')}|${g.san}`;
const top = res.gaps.slice(0, 6).map((g) => [label(g), g.type, Math.round(g.weight * 1000) / 1000]);
assert.deepEqual(top, [
  ['e4 e5 Nf3 Nc6 Bb5|a6', 'missing', 0.28],
  ['e4 c5 Nf3|d6', 'missing', 0.12],
  ['e4 e5 Nf3 Nc6 Bb5|Nf6', 'missing', 0.12],
  ['e4|e6', 'unanswered', 0.1],
  ['e4 c5 Nf3|Nc6', 'missing', 0.09],
  ['e4 c5 Nf3|e6', 'missing', 0.09],
]);
const find = (l) => res.gaps.find((g) => label(g) === l);
assert.equal(find('e4|c6').common, true, '8% of games is common');
assert.equal(find('e4|d5').common, false, '2% is below the 5% line');
assert.equal(find('e4|d5').share, 0.02);
assert.ok(!find('e4|e5') && !find('e4|c5'), 'answered moves are not gaps');
assert.ok(!res.gaps.some((g) => g.sans[0] === 'd4'), 'your own alternatives are not explored');
assert.equal(res.checked, 4, 'only positions where the opponent moves are asked about');
assert.match(find('e4 e5 Nf3 Nc6 Bb5|a6').name, /Ruy Lopez/);

// ---------- rare lines are not asked about ----------
asked.length = 0;
res = await scanGaps(white, 'white', { getMoves, minReach: 0.45 });
assert.equal(res.checked, 2, 'after 1. e4 (100%) and 2. Nf3 (50%)');
assert.ok(!res.gaps.some((g) => g.san === 'a6'), 'the 40% Ruy Lopez position is skipped at 45%');

// an unanswered move below the limit is still reported, without a weight
const deep = { children: [] };
importPgn('1. e4 c5 2. Nf3 d6 *', deep);
res = await scanGaps(deep, 'white', { getMoves, minReach: 0.5 });
const d6 = res.gaps.find((g) => g.san === 'd6');
assert.equal(d6.type, 'unanswered');
assert.equal(d6.weight, null);
assert.equal(res.gaps.at(-1), d6, 'unknown weights sort last');

// ---------- Black: the first position is the opponent's ----------
const black = { children: [] };
assert.equal(importPgn('1. e4 (1. d4 d5) 1... e5 *', black).errors.length, 0);
res = await scanGaps(black, 'black', { getMoves });
assert.deepEqual(res.gaps.slice(0, 2).map((g) => [label(g), Math.round(g.weight * 100) / 100]),
  [['|Nf3', 0.1], ['|c4', 0.05]]);
assert.ok(res.gaps.some((g) => label(g) === 'e4 e5|Nf3') === false, 'no data after 2. Nf3 here means no gaps there');

// ---------- transpositions add up ----------
const DATA2 = new Map();
const pos = (line) => { const c = new Chess(); for (const s of line.split(' ')) c.move(s); return fenKey(c.fen()); };
DATA2.set(pos('Nf3'), [{ san: 'd5', n: 50 }, { san: 'Nf6', n: 50 }]);
DATA2.set(pos('Nf3 d5 d4'), [{ san: 'Nf6', n: 100 }]);
DATA2.set(pos('d4'), [{ san: 'd5', n: 50 }, { san: 'Nf6', n: 50 }]);
const trans = { children: [] };
assert.equal(importPgn('1. Nf3 (1. d4 d5 2. Nf3) 1... d5 2. d4 *', trans).errors.length, 0);
res = await scanGaps(trans, 'white', { getMoves: async (fen) => { const m = DATA2.get(fenKey(fen)) || []; return { total: m.reduce((s, x) => s + x.n, 0), moves: m }; } });
const nf6 = res.gaps.filter((g) => g.san === 'Nf6' && g.sans.length === 3);
assert.equal(nf6.length, 1, 'the same position reached twice is listed once');
assert.equal(nf6[0].weight, 1, 'with both routes added: 50% + 50%');

// ---------- stopping and errors ----------
const ctrl = new AbortController();
let updates = 0;
res = await scanGaps(white, 'white', { getMoves, onUpdate: () => { if (++updates === 2) ctrl.abort(); }, signal: ctrl.signal });
assert.equal(res.aborted, true);
assert.equal(res.checked, 2);

let n = 0;
res = await scanGaps(white, 'white', {
  getMoves: async (fen) => { if (++n === 3) throw new Error('Offline'); return getMoves(fen); },
});
assert.equal(res.error.message, 'Offline');
assert.equal(res.checked, 2);
assert.ok(res.gaps.length > 0, 'gaps found before the error are kept');

// ---------- formatting ----------
assert.equal(percent(0.28), '28%');
assert.equal(percent(0.031), '3.1%');
assert.equal(percent(0.02), '2%');
assert.equal(percent(0.0035), '0.35%');
assert.equal(percent(0.004), '0.4%');
assert.equal(percent(0.00001), '<0.01%');

console.log('ok — gap scan');
