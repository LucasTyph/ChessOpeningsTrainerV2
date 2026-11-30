// Optional account sync through Supabase. The whole state is kept in one row
// per user; each sync pulls it, merges it with the local copy (merge.js) and
// pushes the result, retrying if another device pushed in between.

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './sync-config.js';
import { state, applySynced, onSave, onIdle, isBusy } from './store.js';
import { merge, stable } from './merge.js';

const TABLE = 'user_state';
const LAST_KEY = 'chess-openings-trainer.last-sync';
const PRE_SYNC_KEY = 'chess-openings-trainer.before-first-sync';
const DEBOUNCE_MS = 4000;

export const syncConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let sb = null;
let user = null;
let status = syncConfigured ? 'signedout' : 'off'; // off | signedout | idle | syncing | offline | error
let lastError = '';
let lastSynced = Number(readLocal(LAST_KEY)) || 0;
let pending = false;
let running = null;
let timer = null;
let onRemoteChange = () => {};
const listeners = new Set();

function readLocal(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeLocal(key, v) { try { localStorage.setItem(key, v); } catch { /* ignore */ } }

function setStatus(s, err = '') {
  status = s;
  lastError = err;
  for (const fn of listeners) fn();
}

export const syncInfo = () => ({ status, user: user?.email || null, lastSynced, error: lastError });
export const onSyncChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/**
 * Sign-in settings. The sign-in email either has a code to type, or only a
 * link (Supabase's built-in email). The link opens the app with the session
 * after "#" (the implicit flow), which the client reads on start; that keeps
 * it apart from the Lichess sign-in, which returns with "?code=".
 */
export const AUTH_OPTIONS = {
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: true,
  flowType: 'implicit',
  storageKey: 'chess-openings-trainer.auth',
};

/** Sign-in links only work when the app is served from a web address. */
export const canUseLink = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol);

const linkInAddress = () => typeof location !== 'undefined' && /(^|[#&])(access_token|error_description|error_code)=/.test(location.hash || '');

/**
 * Start syncing in the background. `changed` runs when synced data altered
 * what is on screen; `onLink` (optional) gets 'signed-in' or the error text
 * when the app was opened from a sign-in link. Tests pass their own client.
 */
export async function initSync(changed, client = null, { onLink = null } = {}) {
  const fromLink = linkInAddress();
  const linkError = fromLink ? new URLSearchParams(location.hash.slice(1)).get('error_description') : null;
  sb = client || (syncConfigured ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: AUTH_OPTIONS }) : null);
  if (!sb) return;
  onRemoteChange = changed;
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  setStatus(user ? 'idle' : 'signedout');
  if (fromLink) {
    // Remove the tokens from the address bar either way.
    if (linkInAddress()) history.replaceState(null, '', location.pathname + location.search);
    if (onLink) onLink(user && !linkError ? 'signed-in' : (linkError || 'The sign-in link did not work').replace(/\+/g, ' '));
  }
  sb.auth.onAuthStateChange((_event, session) => {
    const was = user?.id;
    user = session?.user || null;
    if (!user) setStatus('signedout');
    else if (user.id !== was) syncSoon(0);
  });

  onSave(() => syncSoon());
  onIdle(() => { if (pending) syncSoon(500); });
  window.addEventListener('online', () => syncSoon(0));
  window.addEventListener('offline', () => user && setStatus('offline'));
  document.addEventListener('visibilitychange', () => syncSoon(document.hidden ? 0 : 300));
  if (user) syncSoon(0);
}

/** Schedule a sync; repeated calls within the delay collapse into one. */
export function syncSoon(delay = DEBOUNCE_MS) {
  if (!sb || !user) return;
  pending = true;
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow(); }, delay);
}

export function syncNow() {
  if (!sb || !user) return Promise.resolve();
  if (isBusy()) { pending = true; return Promise.resolve(); } // after the training session
  if (running) { pending = true; return running; }
  pending = false;
  running = run().finally(() => {
    running = null;
    if (pending) syncSoon(1000);
  });
  return running;
}

async function run() {
  if (navigator.onLine === false) return setStatus('offline');
  setStatus('syncing');
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: row, error } = await sb.from(TABLE).select('rev, data').eq('user_id', user.id).maybeSingle();
      if (error) throw error;

      const local = JSON.parse(JSON.stringify(state));
      const merged = merge(local, row?.data || null);

      if (!row) {
        writeLocal(PRE_SYNC_KEY, JSON.stringify(local));
        const { error: e } = await sb.from(TABLE).insert({ user_id: user.id, rev: 1, data: merged });
        if (e && e.code === '23505') continue; // another device created it first
        if (e) throw e;
      } else if (stable(merged) !== stable(row.data)) {
        const { data: done, error: e } = await sb.from(TABLE)
          .update({ rev: row.rev + 1, data: merged, updated_at: new Date().toISOString() })
          .eq('user_id', user.id).eq('rev', row.rev)
          .select('rev');
        if (e) throw e;
        if (!done.length) continue; // someone pushed in between: pull again
      }

      if (isBusy()) { pending = true; setStatus('idle'); return; } // apply after the session
      // Local changes made while this sync was in flight are merged in too,
      // and pushed by the follow-up sync.
      const now = JSON.parse(JSON.stringify(state));
      const final = merge(now, merged);
      const visible = (s) => stable({ trees: s.trees, srs: s.srs, settings: s.settings });
      const screenChanged = visible(final) !== visible(now);
      applySynced(final);
      if (stable(final) !== stable(merged)) pending = true;
      lastSynced = Date.now();
      writeLocal(LAST_KEY, String(lastSynced));
      setStatus('idle');
      if (screenChanged) onRemoteChange();
      return;
    }
    throw new Error('Too many devices syncing at once; will try again');
  } catch (e) {
    const msg = e?.message || String(e);
    if (navigator.onLine === false || /fetch|network/i.test(msg)) setStatus('offline');
    else setStatus('error', msg);
  }
}

/** Email a sign-in link (and a code, if the email template includes one). */
export async function sendCode(email) {
  const options = { shouldCreateUser: false };
  if (canUseLink()) options.emailRedirectTo = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options });
  if (error) throw error;
}

export async function verifyCode(email, token) {
  const { data, error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
  user = data.user;
  setStatus('idle');
  await syncNow();
}

export async function signOut() {
  await sb.auth.signOut();
  user = null;
  setStatus('signedout');
}
