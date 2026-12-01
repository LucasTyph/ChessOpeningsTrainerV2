// Lichess connection and opening explorer, against a fake Lichess.
// Run: node test/lichess.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
};
let assigned = null;
globalThis.location = {
  protocol: 'https:', origin: 'https://me.github.io', pathname: '/ChessOpeningsTrainerV2/', search: '', hash: '',
  assign: (u) => { assigned = u; },
};
globalThis.history = { replaceState: (_s, _t, url) => { location.search = url.includes('?') ? url.slice(url.indexOf('?')) : ''; } };

// ---------- fake Lichess ----------
const calls = [];
const lichess = { valid: new Set(['lip_personal123']), explorerStatus: 200, down: false };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function fakeFetch(url, init = {}) {
  const u = new URL(url);
  const auth = new Headers(init.headers).get('authorization');
  calls.push({ method: init.method || 'GET', path: u.pathname, search: u.searchParams, auth, body: init.body });
  if (lichess.down) throw new TypeError('Failed to fetch');
  if (u.pathname === '/api/token' && init.method === 'POST') {
    const b = new URLSearchParams(init.body);
    const challenge = createHash('sha256').update(b.get('code_verifier')).digest('base64url');
    if (b.get('code') !== 'good-code' || challenge !== lichess.challenge || b.get('client_id') !== 'chess-openings-trainer') return json(400, { error: 'invalid_grant' });
    lichess.valid.add('lio_fromoauth');
    return json(200, { token_type: 'Bearer', access_token: 'lio_fromoauth', expires_in: 31536000 });
  }
  if (u.pathname === '/api/token' && init.method === 'DELETE') { lichess.valid.delete(auth.slice(7)); return new Response(null, { status: 204 }); }
  if (u.pathname === '/api/account') {
    return lichess.valid.has(auth?.slice(7)) ? json(200, { id: 'me', username: 'Me' }) : json(401, { error: 'No such token' });
  }
  if (u.hostname === 'explorer.lichess.ovh') {
    if (!lichess.valid.has(auth?.slice(7))) return new Response('401', { status: 401 });
    if (lichess.explorerStatus !== 200) return new Response('', { status: lichess.explorerStatus });
    return json(200, {
      white: 600, draws: 100, black: 300,
      moves: [
        { uci: 'e2e4', san: 'e4', white: 300, draws: 50, black: 150 },
        { uci: 'd2d4', san: 'd4', white: 200, draws: 30, black: 120 },
        { uci: 'g1f3', san: 'Nf3', white: 100, draws: 20, black: 30 },
      ],
      opening: null,
    });
  }
  return json(404, {});
}

const L = await import('../src/lichess.js');
const { knownMoves, exploreRows } = await import('../src/explore.js');
const { compact } = await import('../src/format.js');
L._setTesting({ fetch: fakeFetch, cache: new Map() });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const settings = { explorerDb: 'lichess', ratings: [1600, 1800, 2000], speeds: ['blitz', 'rapid'] };

// ---------- query and labels ----------
let q = new URLSearchParams(L.explorerQuery(settings, START).split('?')[1]);
assert.equal(q.get('ratings'), '1600,1800,2000');
assert.equal(q.get('speeds'), 'blitz,rapid');
assert.equal(q.get('fen'), START);
assert.ok(L.explorerQuery({ explorerDb: 'masters' }, START).startsWith('masters?'));
assert.equal(L.describeExplorer(settings), 'Lichess 1600–2199, blitz/rapid');
assert.equal(L.describeExplorer({ ratings: [2200, 2500], speeds: L.SPEEDS }), 'Lichess 2200+, all speeds');
assert.equal(L.describeExplorer({ ratings: [1200, 2000], speeds: ['blitz'] }), 'Lichess 1200, 2000, blitz');
assert.equal(L.describeExplorer({ explorerDb: 'masters' }), 'Masters games');
assert.equal(compact(1234567), '1.2M');
assert.equal(compact(45210), '45k');
assert.equal(compact(1500), '1.5k');
assert.equal(compact(950), '950');

// ---------- not connected: the book is used ----------
assert.equal(L.lichessAuth(), null);
let km = await knownMoves(START, settings);
assert.equal(km.source, 'book');
assert.equal(km.note, null);
assert.ok(!calls.length, 'no requests without an account');

// ---------- pasted token ----------
await assert.rejects(L.useLichessToken('short'), /does not look like/);
await assert.rejects(L.useLichessToken('lip_wrongtoken'), /did not accept/);
assert.equal(await L.useLichessToken('  lip_personal123 '), 'Me');
assert.equal(L.lichessAuth().via, 'pasted');

// ---------- explorer data ----------
calls.length = 0;
km = await knownMoves(START, settings);
assert.equal(km.source, 'games');
assert.equal(km.total, 1000);
assert.equal(km.label, 'Lichess 1600–2199, blitz/rapid');
assert.deepEqual(km.moves[0], { san: 'e4', n: 500, white: 300, draws: 50, black: 150 });
assert.equal(calls[0].auth, 'Bearer lip_personal123');
const rows = exploreRows(km.moves, [{ san: 'd4', children: [] }], km.total);
assert.equal(rows[0].share, 0.5, 'shares are of all games in the position');
assert.ok(rows[1].node && rows[1].main);

// cached: no second request, also with different move counters in the FEN
calls.length = 0;
const again = await L.explore(START.replace('0 1', '3 7'), settings);
assert.equal(again.cached, true);
assert.equal(calls.length, 0);
// other settings are a different question
await L.explore(START, { ...settings, ratings: [2500] });
assert.equal(calls.length, 1);

// offline with an old answer: the old answer is used
const cache = new Map();
L._setTesting({ cache });
await L.explore(START, settings);
for (const v of cache.values()) v.at -= 40 * 86400000;
lichess.down = true;
assert.equal((await L.explore(START, settings)).cached, true);
// offline with nothing saved: book, with a note
km = await knownMoves(START, { ...settings, ratings: [0] });
assert.equal(km.source, 'book');
assert.match(km.note, /Could not reach Lichess/);
lichess.down = false;

// token revoked on lichess.org
lichess.valid.delete('lip_personal123');
await assert.rejects(L.explore(START, { ...settings, speeds: ['bullet'] }), /connect again in Settings/);

// ---------- disconnect: a pasted token is only forgotten ----------
lichess.valid.add('lip_personal123');
calls.length = 0;
await L.disconnectLichess();
assert.equal(L.lichessAuth(), null);
assert.ok(!calls.some((c) => c.method === 'DELETE'));

// ---------- sign in through lichess.org ----------
await L.startLichessLogin();
const authUrl = new URL(assigned);
assert.equal(authUrl.origin + authUrl.pathname, 'https://lichess.org/oauth');
assert.equal(authUrl.searchParams.get('redirect_uri'), 'https://me.github.io/ChessOpeningsTrainerV2/');
assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
assert.equal(authUrl.searchParams.get('scope'), null, 'no permissions asked');
lichess.challenge = authUrl.searchParams.get('code_challenge');

// a stranger's redirect with the wrong state is ignored
location.search = '?code=good-code&state=forged';
assert.equal(await L.finishLichessLogin(), null);
assert.equal(L.lichessAuth(), null);
assert.equal(location.search, '', 'the code is removed from the address');

// cancelled on lichess.org
await L.startLichessLogin();
let state = new URL(assigned).searchParams.get('state');
location.search = `?error=access_denied&state=${state}`;
assert.equal(await L.finishLichessLogin(), 'denied');

// approved
await L.startLichessLogin();
const url2 = new URL(assigned);
lichess.challenge = url2.searchParams.get('code_challenge');
state = url2.searchParams.get('state');
location.search = `?code=good-code&state=${state}`;
let notified = 0;
const off = L.onLichessChange(() => notified++);
assert.equal(await L.finishLichessLogin(), 'connected');
assert.deepEqual([L.lichessAuth().user, L.lichessAuth().via, L.lichessAuth().token], ['Me', 'oauth', 'lio_fromoauth']);
assert.ok(L.lichessAuth().expires > Date.now());
assert.equal(notified, 1);
assert.equal(location.search, '');
// the same code cannot be replayed
location.search = `?code=good-code&state=${state}`;
assert.equal(await L.finishLichessLogin(), null);

// disconnect revokes a token the app created
calls.length = 0;
await L.disconnectLichess();
assert.ok(calls.some((c) => c.method === 'DELETE' && c.auth === 'Bearer lio_fromoauth'));
assert.ok(!lichess.valid.has('lio_fromoauth'));
off();

// ---------- too many requests: the book is used ----------
await L.useLichessToken('lip_personal123');
lichess.explorerStatus = 429;
km = await knownMoves(START, { ...settings, speeds: ['classical'] });
assert.equal(km.source, 'book');
assert.match(km.note, /slow down/);

console.log('ok — lichess');
