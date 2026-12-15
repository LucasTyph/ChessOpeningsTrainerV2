// Quick checks of the PGN and scheduling logic. Run: node test/logic.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };

const { state, touchTrees, today } = await import('../src/store.js');
const { countMoves } = await import('../src/tree.js');
const { importPgn, exportPgn } = await import('../src/pgn.js');
const { getDeck, getToday, buildQueue, introduce, grade, allowMoreNew } = await import('../src/srs.js');
const { SAMPLE_WHITE, SAMPLE_BLACK } = await import('../src/sample.js');

// --- PGN import ---
let r = importPgn(SAMPLE_WHITE, state.trees.white);
assert.equal(r.errors.length, 0, r.errors.join('; '));
assert.equal(r.games, 1);
const whiteMoves = countMoves(state.trees.white);
assert.equal(r.added, whiteMoves);
r = importPgn(SAMPLE_BLACK, state.trees.black);
assert.equal(r.errors.length, 0, r.errors.join('; '));

// re-import adds nothing
assert.equal(importPgn(SAMPLE_WHITE, state.trees.white).added, 0);

// round trip through export
for (const color of ['white', 'black']) {
  const pgn = exportPgn(state.trees[color], color);
  const copy = { children: [] };
  const rr = importPgn(pgn, copy);
  assert.equal(rr.errors.length, 0, rr.errors.join('; '));
  assert.deepEqual(copy, state.trees[color], `${color} round trip`);
}

// messy input: NAGs, annotations, zeros for castling, multiple games, bad move
const messy = `[Event "a"]\n1.e4! e5 $1 2.Nf3 {dev [%cal Gg1f3]} Nc6 3.Bc4 Bc5 4.0-0 Nf6?! 1-0\n\n[Event "b"]\n1. d4 d5 2. Qh5 (2. c4 e6) 2... Nf6 *`;
const t = { children: [] };
r = importPgn(messy, t);
assert.equal(r.games, 2);
assert.equal(r.errors.length, 1);
assert.equal(t.children.length, 2);
assert.equal(t.children[0].children[0].children[0].comment, 'dev');
assert.equal(countMoves(t), 8 + 4);

// a draw written ½-½, and a byte order mark at the start, are not taken for moves
r = importPgn('﻿1. e4 e5 2. Nf3 ½-½', { children: [] });
assert.deepEqual([r.games, r.added, r.errors.length], [1, 3, 0]);

// --- deck ---
touchTrees();
const deck = getDeck();
assert.ok(deck.cards.length > 0);
assert.ok(deck.cards.every((c) => c.color === 'white' ? c.path.length % 2 === 0 : c.path.length % 2 === 1));
assert.equal(new Set(deck.cards.map((c) => c.key)).size, deck.cards.length);

// --- scheduling ---
state.settings.newPerDay = 4;
state.settings.learnReps = 2;
let td = getToday();
assert.equal(td.fresh.length, 4);
assert.deepEqual(td.fresh.map((c) => c.color), ['white', 'black', 'white', 'black']);
let q = buildQueue();
assert.equal(q.length, 4);

const card = q[0];
introduce(card);
assert.equal(state.srs[card.key].s, 'learn');
assert.equal(grade(card, true).again, true);   // 1 of 2
assert.equal(grade(card, false).again, true);  // reset
assert.equal(grade(card, true).again, true);
let g = grade(card, true);                      // graduates
assert.equal(g.again, false);
assert.equal(state.srs[card.key].s, 'review');
assert.equal(state.srs[card.key].due, today() + 1);

td = getToday();
assert.equal(td.fresh.length, 3, 'new allowance used up by one');
assert.equal(td.nextDueIn, 1);
allowMoreNew(5);
assert.equal(getToday().fresh.length, 8);

// review tomorrow: interval grows; lapse resets
state.srs[card.key].due = today();
g = grade(card, true);
assert.ok(g.ivl >= 2 && g.ivl <= 3, `ivl ${g.ivl}`);
// a late review counts as if it was on time: learned, then not opened for 12 days
state.srs[card.key] = { s: 'review', streak: 2, ease: 2.5, ivl: 1, due: today() - 11, lapses: 0 };
g = grade(card, true);
assert.equal(g.ivl, 3);
assert.equal(state.srs[card.key].due, today() + 3, 'counted from the day it was answered');
state.srs[card.key].due = today();
g = grade(card, false);
assert.equal(g.again, true);
assert.equal(state.srs[card.key].s, 'learn');
assert.ok(state.srs[card.key].ease < 2.5);

// --- opening book ---
const { nameForLine, lookup } = await import('../src/openings.js');
const { Chess } = await import('chess.js');
assert.match(nameForLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']), /^C\d\d Ruy Lopez/);
assert.match(nameForLine(['e4', 'c5']), /Sicilian Defense/);
assert.equal(nameForLine([]), null);
// named by position, so a transposition gets the same name
assert.equal(nameForLine(['Nf3', 'd5', 'd4']), nameForLine(['d4', 'd5', 'Nf3']));
const startMoves = lookup(new Chess().fen()).moves.map((m) => m.san);
assert.ok(startMoves.indexOf('e4') < 2 && startMoves.includes('d4'), startMoves.slice(0, 4).join());

// --- full line ---
const { pickLine, moveState } = await import('../src/srs.js');
state.srs = {};
assert.equal(pickLine(), null, 'no line before anything is learned');
const main = deck.lines.find((l) => l.color === 'white' && l.sans.join(' ').startsWith('e4 e5 Nf3 Nc6 Bc4 Bc5'));
main.steps.slice(0, 3).forEach((st) => { state.srs[st.key] = { s: 'review', ivl: 30, due: today() + 5, ease: 2.5, lapses: 0 }; });
const line = pickLine();
assert.equal(line.color, 'white');
assert.deepEqual(line.sans, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], 'cut before the first unlearned move');
assert.equal(line.steps.length, 3);
assert.equal(moveState(main.steps[0].key), 'mature');
assert.equal(moveState(main.steps[3].key), 'new');

// A move put into today's training from Your games, not yet shown: still new,
// due today, shown first, and not part of a full line.
const { cardKind } = await import('../src/srs.js');
const unshown = getDeck().cards.find((c) => c.key === main.steps[3].key);
const countBefore = state.daily.newCount;
introduce(unshown, { shown: false });
assert.equal(cardKind(unshown), 'new');
assert.ok(getToday().learning.includes(unshown), 'in today\'s training');
assert.equal(pickLine().steps.length, 3, 'a full line stops before it');
introduce(unshown); // shown in the session
assert.equal(cardKind(unshown), 'learn');
assert.equal(state.daily.newCount, countBefore + 1, 'counted once');

// --- coverage gaps ---
const { findGaps } = await import('../src/gaps-book.js');
const gaps = findGaps('white');
const caro = gaps.find((x) => x.type === 'missing' && x.sans.join(' ') === 'e4' && x.san === 'c6');
assert.ok(caro && /Caro-Kann/.test(caro.name) && caro.common, 'Caro-Kann is a common gap after 1. e4');
assert.ok(!gaps.some((x) => x.sans.join(' ') === 'e4' && x.san === 'e5'), 'covered replies are not gaps');
const bare = { children: [] };
importPgn('1. e4 e5 2. Nf3 Nc6 *', bare);
state.trees.white = bare;
touchTrees();
const un = findGaps('white').filter((x) => x.type === 'unanswered');
assert.deepEqual(un.map((x) => x.san), ['Nc6']);
assert.equal(findGaps('white')[0].type, 'unanswered', 'unanswered moves come first');

// --- typed moves ---
const { parseMoveText, addMoves } = await import('../src/pgn.js');
assert.deepEqual(parseMoveText('1. e4 e5 2.Nf3 Nc6!? 3. Bb5 {Spanish} 1-0'), { fromStart: true, words: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] });
assert.deepEqual(parseMoveText('  Nf3 Nc6 Bb5'), { fromStart: false, words: ['Nf3', 'Nc6', 'Bb5'] });
assert.deepEqual(parseMoveText('5... a6 6. 0-0 *'), { fromStart: false, words: ['a6', 'O-O'] });
assert.equal(parseMoveText('1... e5').fromStart, false, 'a black first move continues from the current position');
assert.deepEqual(parseMoveText('0-0-0 12 Kb1').words, ['O-O-O', 'Kb1']);
const castled = { children: [] };
assert.equal(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 Nf6 *', castled).errors.length, 0, 'castling written with zeros after a space');
const typed = { children: [] };
let chessT = new Chess();
let res = addMoves(typed, chessT, ['e4', 'e5', 'nf3']);
assert.equal(res.error, null);
assert.deepEqual(res.nodes.map((n) => n.san), ['e4', 'e5', 'Nf3'], 'lower-case piece letters are understood');
assert.equal(res.added, 3);
res = addMoves(res.nodes[2], chessT, ['Nc6', 'Ke3', 'Bb5']);
assert.equal(res.added, 1);
assert.match(res.error, /^Ke3 /);
chessT = new Chess();
assert.equal(addMoves(typed, chessT, ['e4', 'e5']).added, 0, 'existing moves are not duplicated');

// --- explore rows ---
const { knownMoves, exploreRows } = await import('../src/explore.js');
const known = await knownMoves(new Chess().fen());
assert.equal(known.source, 'book');
assert.ok(known.moves[0].n >= known.moves[1].n, 'most common first');
const rep = { children: [] };
importPgn('1. e4 (1. a3) *', rep);
let rows = exploreRows(known.moves, rep.children);
const e4 = rows.find((r) => r.san === 'e4');
assert.ok(e4.node && e4.main && e4.share > 0.1);
assert.ok(Math.abs(rows.reduce((s, r) => s + r.share, 0) - 1) < 1e-9);
assert.ok(!rows.find((r) => r.san === 'd4').node);
rows = exploreRows([{ san: 'd4', n: 3 }, { san: 'e4', n: 1 }], rep.children);
assert.deepEqual(rows.map((r) => [r.san, r.share, !!r.node, r.main]),
  [['d4', 0.75, false, false], ['e4', 0.25, true, true], ['a3', 0, true, false]], 'unknown repertoire moves come last');

console.log(`ok — ${deck.cards.length} cards, ${whiteMoves} white-tree moves`);
