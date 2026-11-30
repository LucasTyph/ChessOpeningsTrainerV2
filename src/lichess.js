// Lichess: account connection (OAuth with PKCE, or a pasted personal token)
// and the opening explorer. The token is kept on this device only; it is
// neither part of the saved state nor synced.

import { fenKey } from './openings.js';

const LICHESS = 'https://lichess.org';
const EXPLORER = 'https://explorer.lichess.ovh';
const CLIENT_ID = 'chess-openings-trainer';
const AUTH_KEY = 'chess-openings-trainer.lichess';
const PENDING_KEY = 'chess-openings-trainer.lichess-pending';
const CACHE_DAYS = 30;
const GAP_MS = 250; // minimum time between explorer requests

export const RATINGS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

let fetchImpl = (...args) => fetch(...args);
/** Tests replace fetch and storage. */
export function _setTesting({ fetch: f, cache } = {}) {
  if (f) fetchImpl = f;
  if (cache) memCache = cache;
}

function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function write(key, v) { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }

const listeners = new Set();
export const onLichessChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = () => { for (const fn of listeners) fn(); };

/** { token, user, via: 'oauth' | 'pasted', expires } or null. */
export function lichessAuth() {
  const a = read(AUTH_KEY);
  if (!a || !a.token) return null;
  if (a.expires && a.expires < Date.now()) return null;
  return a;
}

/** Signing in through lichess.org needs the app served from a web address. */
export const canRedirect = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol);

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const redirectUri = () => location.origin + location.pathname;

/** Go to lichess.org to approve; the app is reopened with ?code=… afterwards. */
export async function startLichessLogin() {
  const verifier = randomString(48);
  const state = randomString(16);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  write(PENDING_KEY, { verifier, state, redirect: redirectUri(), at: Date.now() });
  const q = new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, redirect_uri: redirectUri(),
    code_challenge_method: 'S256', code_challenge: challenge, state,
  });
  location.assign(`${LICHESS}/oauth?${q}`);
}

/**
 * Finish a sign-in when the page was opened by lichess.org's redirect.
 * Returns 'connected', 'denied', 'failed' or null when there was nothing to do.
 */
export async function finishLichessLogin() {
  if (!canRedirect()) return null;
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const error = params.get('error');
  const state = params.get('state');
  if (!code && !error) return null;
  const pending = read(PENDING_KEY);
  // Clean the address bar either way.
  history.replaceState(null, '', location.pathname + location.hash);
  if (!pending || pending.state !== state) return null;
  write(PENDING_KEY, null);
  if (error) return 'denied';
  try {
    const res = await fetchImpl(`${LICHESS}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, code_verifier: pending.verifier,
        redirect_uri: pending.redirect, client_id: CLIENT_ID,
      }),
    });
    if (!res.ok) return 'failed';
    const tok = await res.json();
    const user = await accountName(tok.access_token);
    write(AUTH_KEY, {
      token: tok.access_token, user, via: 'oauth',
      expires: tok.expires_in ? Date.now() + tok.expires_in * 1000 : null,
    });
    changed();
    return 'connected';
  } catch {
    return 'failed';
  }
}

async function accountName(token) {
  const res = await fetchImpl(`${LICHESS}/api/account`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new Error('Lichess did not accept that token');
  if (!res.ok) throw new Error(`Lichess answered ${res.status}`);
  return (await res.json()).username;
}

/** Use a personal token (for the downloaded file, or instead of signing in). */
export async function useLichessToken(token) {
  const t = token.trim();
  if (!/^[\w-]{10,}$/.test(t)) throw new Error('That does not look like a Lichess token');
  const user = await accountName(t);
  write(AUTH_KEY, { token: t, user, via: 'pasted', expires: null });
  changed();
  return user;
}

export async function disconnectLichess() {
  const a = lichessAuth();
  write(AUTH_KEY, null);
  changed();
  // A token this app created is revoked; a pasted one may be used elsewhere, so it is only forgotten.
  if (a && a.via === 'oauth') {
    try { await fetchImpl(`${LICHESS}/api/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${a.token}` } }); } catch { /* offline */ }
  }
}

// ---------- explorer ----------

/** Query parameters for the explorer settings; also part of the cache key. */
export function explorerQuery(settings, fen) {
  if (settings.explorerDb === 'masters') return `masters?${new URLSearchParams({ fen, moves: 30, topGames: 0 })}`;
  const ratings = (settings.ratings || []).filter((r) => RATINGS.includes(r));
  const speeds = (settings.speeds || []).filter((s) => SPEEDS.includes(s));
  return `lichess?${new URLSearchParams({
    variant: 'standard', fen,
    speeds: (speeds.length ? speeds : SPEEDS).join(','),
    ratings: (ratings.length ? ratings : RATINGS).join(','),
    moves: 30, topGames: 0, recentGames: 0,
  })}`;
}

/** Short description of the settings, e.g. "Lichess 1600–2199, blitz/rapid". */
export function describeExplorer(settings) {
  if (settings.explorerDb === 'masters') return 'Masters games';
  const r = [...(settings.ratings || [])].filter((x) => RATINGS.includes(x)).sort((a, b) => a - b);
  let range = 'all ratings';
  if (r.length && r.length < RATINGS.length) {
    const contiguous = r.every((x, i) => i === 0 || RATINGS.indexOf(x) === RATINGS.indexOf(r[i - 1]) + 1);
    const top = (x) => { const i = RATINGS.indexOf(x); return i === RATINGS.length - 1 ? null : RATINGS[i + 1] - 1; };
    range = contiguous
      ? (top(r[r.length - 1]) === null ? `${r[0]}+` : `${r[0]}–${top(r[r.length - 1])}`)
      : r.join(', ');
  }
  const s = (settings.speeds || []).filter((x) => SPEEDS.includes(x));
  return `Lichess ${range}, ${s.length && s.length < SPEEDS.length ? s.join('/') : 'all speeds'}`;
}

// Cache: IndexedDB in the browser, a Map otherwise.
let memCache = null;
let dbPromise = null;

function idb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open('chess-openings-trainer', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('explorer');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbPromise;
}

async function cacheGet(key) {
  if (memCache) return memCache.get(key) || null;
  const db = await idb();
  if (!db) return null;
  return new Promise((resolve) => {
    const req = db.transaction('explorer').objectStore('explorer').get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

async function cacheSet(key, value) {
  if (memCache) { memCache.set(key, value); return; }
  const db = await idb();
  if (!db) return;
  try { db.transaction('explorer', 'readwrite').objectStore('explorer').put(value, key); } catch { /* full or blocked */ }
}

export async function clearExplorerCache() {
  if (memCache) { memCache.clear(); return; }
  const db = await idb();
  if (db) db.transaction('explorer', 'readwrite').objectStore('explorer').clear();
}

// One request at a time, spaced out; after "too many requests", wait.
let queue = Promise.resolve();
let lastAt = 0;
let pausedUntil = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function queued(fn) {
  const run = queue.then(async () => {
    const now = Date.now();
    const delay = Math.max(lastAt + GAP_MS, pausedUntil) - now;
    if (delay > 0) await wait(delay);
    lastAt = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

export class ExplorerError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

/**
 * Explorer data for a position under the given settings:
 * { total, moves: [{ san, n, white, draws, black }], opening, cached }.
 * Throws ExplorerError ('auth' | 'offline' | 'busy' | 'failed').
 */
export async function explore(fen, settings) {
  const auth = lichessAuth();
  if (!auth) throw new ExplorerError('Not connected to Lichess', 'auth');
  const query = explorerQuery(settings, fen);
  const key = explorerQuery(settings, fenKey(fen)); // move counters do not matter
  const hit = await cacheGet(key);
  const fresh = hit && hit.at > Date.now() - CACHE_DAYS * 86400000;
  if (fresh) return { ...hit.data, cached: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (hit) return { ...hit.data, cached: true };
    throw new ExplorerError('Offline', 'offline');
  }

  let res;
  try {
    res = await queued(() => fetchImpl(`${EXPLORER}/${query}`, { headers: { Authorization: `Bearer ${auth.token}` } }));
  } catch {
    if (hit) return { ...hit.data, cached: true };
    throw new ExplorerError('Could not reach Lichess', 'offline');
  }
  if (res.status === 401) throw new ExplorerError('Lichess no longer accepts the saved token; connect again in Settings', 'auth');
  if (res.status === 429) {
    pausedUntil = Date.now() + 60000;
    if (hit) return { ...hit.data, cached: true };
    throw new ExplorerError('Lichess asked to slow down; try again in a minute', 'busy');
  }
  if (!res.ok) {
    if (hit) return { ...hit.data, cached: true };
    throw new ExplorerError(`Lichess answered ${res.status}`, 'failed');
  }
  const raw = await res.json();
  const data = {
    total: (raw.white || 0) + (raw.draws || 0) + (raw.black || 0),
    moves: (raw.moves || []).map((m) => ({
      san: m.san, n: (m.white || 0) + (m.draws || 0) + (m.black || 0),
      white: m.white || 0, draws: m.draws || 0, black: m.black || 0,
    })),
    opening: raw.opening ? `${raw.opening.eco} ${raw.opening.name}` : null,
  };
  await cacheSet(key, { at: Date.now(), data });
  return { ...data, cached: false };
}
