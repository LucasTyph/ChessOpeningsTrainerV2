// Your games: fetching, PGN files and comparison with the repertoire.
// Run: node test/games.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
};

const G = await import('../src/games.js');
const { importPgn } = await import('../src/pgn.js');

// ---------- comparison ----------
const trees = { white: { children: [] }, black: { children: [] } };
importPgn('1. e4 e5 (1... c5 2. Nf3) (1... e6) 2. Nf3 Nc6 3. Bb5 *', trees.white);
importPgn('1. d4 Nf6 2. c4 e6 *', trees.black);
const game = (color, moves, id) => ({ id, site: 'lichess', color, sans: moves.split(' '), date: id, opponent: 'x', url: '' });
const games = [
  game('white', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4', 1),   // kept, line ended: 3 of your moves
  game('white', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 2),      // forgot Bb5, played Bc4
  game('white', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 3),      // forgot again, same place
  game('white', 'e4 c6 d4 d5', 4),                // surprise: 1... c6
  game('white', 'e4 e6 d4 d5', 5),                // 1... e6 is in the tree without an answer
  game('white', 'd4 d5 c4', 6),                   // forgot 1. e4 right away
  game('black', 'd4 Nf6 c4 e6 Nc3 Bb4', 7),       // kept, 2 of your moves
  game('black', 'e4 c5 Nf3', 8),                  // surprise for Black: 1. e4
  game('black', 'd4 Nf6 Nf3 e6', 9),              // surprise: 2. Nf3
];
const r = G.analyzeGames(games, trees);
assert.equal(r.games, 9);
assert.equal(r.inRepertoire, 9);
assert.equal(r.kept, 6, 'games without a forgotten move');
assert.deepEqual(r.forgot.map((f) => [f.sans.join(' '), f.played, f.prepared.join('/'), f.games.length]),
  [['e4 e5 Nf3 Nc6', 'Bc4', 'Bb5', 2], ['', 'd4', 'e4', 1]]);
assert.equal(r.forgot[0].nodes.length, 4);
assert.equal(r.forgot[0].nodes[3].san, 'Nc6');
assert.deepEqual(r.surprises.map((s) => [s.color, s.sans.join(' '), s.san]).sort(),
  [['black', '', 'e4'], ['black', 'd4 Nf6', 'Nf3'], ['white', 'e4', 'c6']]);
assert.deepEqual(r.unanswered.map((u) => [u.sans.join(' '), u.san, u.played, u.games.length]), [['e4', 'e6', 'd4', 1]]);
// your moves from the repertoire: 3+2+2+1+1+0 (white) and 2+0+1 (black) over 9 games
assert.equal(Math.round(r.depth * 100) / 100, Math.round((12 / 9) * 100) / 100);

// games with no repertoire for that colour are left out
const empty = G.analyzeGames([game('white', 'e4 e5', 1)], { white: { children: [] }, black: trees.black });
assert.equal(empty.inRepertoire, 0);

// ---------- PGN files ----------
const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.11.20"]
[White "MyName"]
[Black "someone"]
[Result "1-0"]

1. e4 {[%clk 0:02:59.9]} 1... e5 {[%clk 0:02:58]} 2. Nf3 Nc6 3. Bc4 1-0

[Event "Rated"]
[White "other"]
[Black "myname"]
[Variant "Chess960"]

1. b3 b6 *

[White "other"]
[Black "MYNAME"]
[Date "2026.11.21"]

1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 0-1

[White "a"]
[Black "b"]

1. e4 e5 *
`;
const parsed = G.parsePgnGames(pgn, ['myname', '']);
assert.equal(parsed.games.length, 2);
assert.equal(parsed.skipped, 2, 'the Chess960 game and a game you did not play');
assert.deepEqual(parsed.games[0].sans, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], 'clock comments are ignored');
assert.equal(parsed.games[0].color, 'white');
assert.equal(parsed.games[1].color, 'black');
assert.equal(parsed.games[1].opponent, 'other');
assert.equal(new Date(parsed.games[1].date).getUTCDate(), 21);

// ---------- fake Lichess and Chess.com ----------
const calls = [];
const lichessGames = [
  { id: 'g3', variant: 'standard', createdAt: 3000, moves: 'e4 c6 d4 d5', players: { white: { user: { name: 'Me' } }, black: { user: { name: 'Opp' } } } },
  { id: 'g2', variant: 'chess960', createdAt: 2000, moves: 'b3 b6', players: { white: { user: { name: 'Me' } }, black: { user: { name: 'X' } } } },
  { id: 'g1', variant: 'standard', createdAt: 1000, moves: 'd4 Nf6 c4 e6', players: { white: { user: { name: 'Opp' } }, black: { user: { name: 'me' } } } },
  { id: 'g0', variant: 'standard', createdAt: 500, initialFen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: 'Kd2', players: { white: { user: { name: 'me' } }, black: { user: { name: 'y' } } } },
];
const chesscomMonths = {
  'https://api.chess.com/pub/player/me2/games/2026/10': { games: [
    { url: 'https://www.chess.com/game/live/1', uuid: 'u1', end_time: 1790000000, rules: 'chess', white: { username: 'Me2' }, black: { username: 'b' }, pgn: '[White "Me2"]\n\n1. e4 e5 2. Nf3 *' },
  ] },
  'https://api.chess.com/pub/player/me2/games/2026/11': { games: [
    { url: 'https://www.chess.com/game/live/2', uuid: 'u2', end_time: 1795000000, rules: 'chess', white: { username: 'c' }, black: { username: 'me2' }, pgn: '[White "c"]\n\n1. d4 {[%clk 0:01:00]} 1... Nf6 *' },
    { url: 'https://www.chess.com/game/live/3', uuid: 'u3', end_time: 1795100000, rules: 'chess960', white: { username: 'me2' }, black: { username: 'd' }, pgn: '1. b3 *' },
  ] },
};
let chesscomBlocked = false;
G._setFetch(async (url, init = {}) => {
  calls.push(url);
  const u = new URL(url);
  if (u.hostname === 'lichess.org') {
    if (u.pathname.endsWith('/nobody')) return new Response('', { status: 404 });
    assert.equal(new Headers(init.headers).get('accept'), 'application/x-ndjson');
    const since = Number(u.searchParams.get('since') || 0);
    const body = lichessGames.filter((g) => g.createdAt >= since).map((g) => JSON.stringify(g)).join('\n');
    return new Response(body, { status: 200 });
  }
  if (u.hostname === 'api.chess.com') {
    if (chesscomBlocked) throw new TypeError('Failed to fetch');
    if (url.endsWith('/archives')) return new Response(JSON.stringify({ archives: Object.keys(chesscomMonths) }), { status: 200 });
    if (chesscomMonths[url]) return new Response(JSON.stringify(chesscomMonths[url]), { status: 200 });
    return new Response('', { status: 404 });
  }
  return new Response('', { status: 404 });
});

let li = await G.fetchLichessGames('Me');
assert.deepEqual(li.map((g) => [g.id, g.color, g.sans.length, g.opponent]), [['lichess:g3', 'white', 4, 'Opp'], ['lichess:g1', 'black', 4, 'Opp']]);
assert.equal(li[1].url, 'https://lichess.org/g1/black');
await assert.rejects(G.fetchLichessGames('nobody'), /no Lichess player called nobody/);

const cc = await G.fetchChesscomGames('Me2');
assert.deepEqual(cc.map((g) => [g.color, g.sans.join(' ')]), [['black', 'd4 Nf6'], ['white', 'e4 e5 Nf3']], 'newest first, chess960 left out');
assert.equal(cc[0].url, 'https://www.chess.com/game/live/2');

// ---------- refresh: stores, then only asks for newer games ----------
calls.length = 0;
let res = await G.refreshGames({ lichessUser: 'Me', chesscomUser: 'Me2', gamesToCheck: 100 });
assert.deepEqual(res, { added: 4, errors: [] });
let stored = G.loadGames();
assert.equal(stored.lichess.games.length, 2);
assert.equal(stored.chesscom.games.length, 2);
assert.ok(stored.checkedAt > 0);
assert.equal(G.allGames(stored).length, 4);

lichessGames.unshift({ id: 'g4', variant: 'standard', createdAt: 4000, moves: 'e4 e5', players: { white: { user: { name: 'Me' } }, black: { user: { name: 'New' } } } });
calls.length = 0;
res = await G.refreshGames({ lichessUser: 'Me', chesscomUser: 'Me2', gamesToCheck: 100 });
assert.equal(res.added, 1);
assert.match(calls.find((c) => c.includes('lichess.org')), /since=3001/);
assert.ok(!calls.some((c) => c.endsWith('/2026/10')), 'old Chess.com months are not fetched again');
stored = G.loadGames();
assert.equal(stored.lichess.games[0].id, 'lichess:g4');

// a blocked Chess.com keeps what was stored and explains the way around it
chesscomBlocked = true;
res = await G.refreshGames({ lichessUser: 'Me', chesscomUser: 'Me2', gamesToCheck: 100 });
assert.equal(res.errors.length, 1);
assert.match(res.errors[0].message, /PGN file/);
assert.equal(G.loadGames().chesscom.games.length, 2);

// a new username starts over; an empty one clears the site
res = await G.refreshGames({ lichessUser: 'Me', chesscomUser: '', gamesToCheck: 1 });
stored = G.loadGames();
assert.equal(stored.chesscom.games.length, 0);
assert.equal(stored.lichess.games.length, 3, 'never fewer than 10 games are kept');

// ---------- met in games, for the Gaps tab ----------
mem['chess-openings-trainer.games'] = JSON.stringify({ lichess: { user: 'Me', games }, chesscom: {}, file: {} });
const met = G.metInGames('white', trees);
assert.equal(met.get('e4|c6'), 1);
assert.equal(met.get('e4|e6'), 1);
assert.equal(met.size, 2);

console.log('ok — games');
