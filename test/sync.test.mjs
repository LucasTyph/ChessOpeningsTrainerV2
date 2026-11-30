// Runs the sync module with the real Supabase client against a fake server.
// Run: node test/sync.test.mjs
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
};
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.document ??= { addEventListener: () => {}, hidden: false, visibilityState: 'visible' };

// ---------- fake Supabase (auth + one table) ----------

const URL_ = 'https://fake.supabase.test';
const USER = { id: '11111111-1111-1111-1111-111111111111', email: 'me@example.com', aud: 'authenticated', role: 'authenticated' };
const server = { row: null, calls: [], beforeUpdate: null, codes: 0 };

function reply(status, body, headers = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json', ...headers },
  });
}
const eq = (params, key) => params.get(key)?.replace(/^eq\./, '');

async function fakeFetch(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  const body = init.body ? JSON.parse(init.body) : null;
  server.calls.push(`${method} ${url.pathname}`);

  if (url.pathname === '/auth/v1/otp') { server.codes++; return reply(200, {}); }
  if (url.pathname === '/auth/v1/verify') {
    if (body.token !== '123456') return reply(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
    const now = Math.floor(Date.now() / 1000);
    return reply(200, { access_token: 'jwt', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: USER });
  }
  if (url.pathname === '/auth/v1/user') return reply(200, USER);
  if (url.pathname === '/auth/v1/logout') return reply(204);

  if (url.pathname === '/rest/v1/user_state') {
    assert.equal(headers.get('authorization'), 'Bearer jwt', 'table calls carry the signed-in token');
    const p = url.searchParams;
    if (method === 'GET') {
      const rows = server.row && eq(p, 'user_id') === USER.id ? [{ rev: server.row.rev, data: server.row.data }] : [];
      if ((headers.get('accept') || '').includes('vnd.pgrst.object')) {
        return rows.length ? reply(200, rows[0]) : reply(406, { code: 'PGRST116', message: 'no rows' });
      }
      return reply(200, rows);
    }
    if (method === 'POST') {
      if (server.row) return reply(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
      const r = Array.isArray(body) ? body[0] : body;
      server.row = { rev: r.rev, data: JSON.parse(JSON.stringify(r.data)) };
      return reply(201, undefined);
    }
    if (method === 'PATCH') {
      if (server.beforeUpdate) { const f = server.beforeUpdate; server.beforeUpdate = null; f(); }
      if (!server.row || String(server.row.rev) !== eq(p, 'rev')) return reply(200, []);
      server.row = { rev: body.rev, data: JSON.parse(JSON.stringify(body.data)) };
      return reply(200, [{ rev: body.rev }]);
    }
  }
  return reply(404, { message: `no route ${method} ${url.pathname}` });
}

// ---------- app modules ----------

const { state, save, touchTrees, setBusy } = await import('../src/store.js');
const { importPgn } = await import('../src/pgn.js');
const { merge, snapshot, stampChanges } = await import('../src/merge.js');
const sync = await import('../src/sync.js');
const { createClient } = await import('@supabase/supabase-js');

const authMem = {};
const client = createClient(URL_, 'public-key', {
  auth: {
    persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
    storage: { getItem: (k) => authMem[k] ?? null, setItem: (k, v) => { authMem[k] = v; }, removeItem: (k) => { delete authMem[k]; } },
  },
  global: { fetch: fakeFetch },
});

let remoteChanges = 0;
await sync.initSync(() => { remoteChanges++; }, client);
assert.equal(sync.syncInfo().status, 'signedout');

// Some local data before signing in.
importPgn('1. e4 e5 2. Nf3 Nc6 *', state.trees.white);
touchTrees();
save();

// ---------- sign in ----------

await sync.sendCode(USER.email);
assert.equal(server.codes, 1);
await assert.rejects(sync.verifyCode(USER.email, '000000'));
await sync.verifyCode(USER.email, '123456');
assert.equal(sync.syncInfo().user, USER.email);
assert.equal(sync.syncInfo().status, 'idle', sync.syncInfo().error);
assert.ok(server.row, 'first sync creates the row');
assert.equal(server.row.rev, 1);
assert.equal(server.row.data.trees.white.children[0].san, 'e4');
assert.ok(mem['chess-openings-trainer.before-first-sync'], 'local data kept aside before the first sync');

// ---------- another device pushes changes ----------

function otherDevice(at, fn) {
  const d = JSON.parse(JSON.stringify(server.row.data));
  const before = snapshot(d);
  fn(d);
  stampChanges(d.meta, before, snapshot(d), at);
  server.row = { rev: server.row.rev + 1, data: d };
}
const now = Date.now();
otherDevice(now + 1000, (d) => { d.trees.white.children[0].children.push({ san: 'c5', children: [] }); });

// meanwhile, a local edit
state.trees.white.children.push({ san: 'd4', children: [] });
touchTrees();
save();

await sync.syncNow();
assert.equal(sync.syncInfo().status, 'idle', sync.syncInfo().error);
const sans = (t) => t.children.map((c) => c.san).sort();
assert.deepEqual(sans(state.trees.white), ['d4', 'e4']);
assert.deepEqual(sans(state.trees.white.children.find((c) => c.san === 'e4')), ['c5', 'e5']);
assert.deepEqual(sans(server.row.data.trees.white), ['d4', 'e4'], 'local edit pushed');
assert.equal(server.row.rev, 3);
assert.equal(remoteChanges, 1, 'the screen is told about the remote change');

// ---------- nothing changed: no write ----------

const revBefore = server.row.rev;
server.calls.length = 0;
await sync.syncNow();
assert.equal(server.row.rev, revBefore);
assert.ok(!server.calls.some((c) => c.startsWith('PATCH')), 'no update when already in sync');

// ---------- a device pushes between our read and our write ----------

state.trees.white.children.push({ san: 'c4', children: [] });
touchTrees();
save();
server.beforeUpdate = () => otherDevice(Date.now() + 2000, (d) => { d.trees.white.children.push({ san: 'Nf3', children: [] }); });
await sync.syncNow();
assert.equal(sync.syncInfo().status, 'idle', sync.syncInfo().error);
assert.deepEqual(sans(state.trees.white), ['Nf3', 'c4', 'd4', 'e4']);
assert.deepEqual(sans(server.row.data.trees.white), ['Nf3', 'c4', 'd4', 'e4']);

// ---------- deleting on one device removes it everywhere ----------

state.trees.white.children = state.trees.white.children.filter((c) => c.san !== 'c4');
touchTrees();
save();
await sync.syncNow();
assert.deepEqual(sans(server.row.data.trees.white), ['Nf3', 'd4', 'e4']);
otherDevice(Date.now() + 3000, (d) => { d.trees.white.children = d.trees.white.children.filter((c) => c.san !== 'd4'); });
await sync.syncNow();
assert.deepEqual(sans(state.trees.white), ['Nf3', 'e4']);

// ---------- no syncing in the middle of a training session ----------

otherDevice(Date.now() + 4000, (d) => { d.trees.white.children.push({ san: 'b3', children: [] }); });
setBusy(true);
await sync.syncNow();
assert.ok(!state.trees.white.children.some((c) => c.san === 'b3'), 'not applied during a session');
setBusy(false); // ends the session: the deferred sync is scheduled
await new Promise((r) => setTimeout(r, 900));
await sync.syncNow();
assert.ok(state.trees.white.children.some((c) => c.san === 'b3'), 'applied after the session');

// ---------- server data equals the local data ----------

assert.equal(JSON.stringify(merge(JSON.parse(JSON.stringify(state)), server.row.data).trees), JSON.stringify(state.trees));

// ---------- sign out ----------

await sync.signOut();
assert.equal(sync.syncInfo().status, 'signedout');
assert.ok(state.trees.white.children.length, 'local data stays after signing out');

console.log('ok — sync');
process.exit(0);
