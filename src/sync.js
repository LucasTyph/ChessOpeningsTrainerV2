// Optional account sync through Supabase. The whole state is kept in one row
// per user; each sync pulls it, merges it with the local copy (merge.js) and
// pushes the result, retrying if another device pushed in between.
//
// During a training session your answers are still pushed, so closing the
// app mid-session loses nothing; only taking in other devices' changes waits
// until the session ends. Before a session starts the app syncs first
// (freshen), so it is not built from out-of-date progress.

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './sync-config.js';
import { state, applySynced, onSave, onIdle, isBusy } from './store.js';
import { merge, stable } from './merge.js';
import { readText, writeText, storageKey } from './storage.js';
import { clone, emitter, servedFromWeb } from './util.js';

const TABLE = 'user_state';
const DEBOUNCE_MS = 4000;

export const syncConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let sb = null;
let user = null;
let status = syncConfigured ? 'signedout' : 'off'; // off | signedout | idle | syncing | offline | error
let lastError = '';
let lastSynced = Number(readText('last-sync')) || 0;
let pending = false;
let deferred = false; // pushed during a session; the merged data is applied after it
let quiet = 0; // while above 0, synced changes are not announced (the caller redraws itself)
let running = null;
let timer = null;
let onRemoteChange = () => {};
const changes = emitter();

function setStatus(s, err = '') {
  status = s;
  lastError = err;
  changes.emit();
}

export const syncInfo = () => ({ status, user: user?.email || null, lastSynced, error: lastError });
export const onSyncChange = changes.on;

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
  storageKey: storageKey('auth'),
};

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
  onIdle(() => { if (pending || deferred) syncSoon(500); });
  window.addEventListener('online', () => syncSoon(0));
  window.addEventListener('offline', () => user && setStatus('offline'));
  document.addEventListener('visibilitychange', () => syncSoon(document.hidden ? 0 : 300));
  if (user) syncSoon(0);
}

/** Schedule a sync; repeated calls within the delay collapse into one. */
function syncSoon(delay = DEBOUNCE_MS) {
  if (!sb || !user) return;
  pending = true;
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow(); }, delay);
}

export function syncNow() {
  if (!sb || !user) return Promise.resolve();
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

      const local = clone(state);
      const merged = merge(local, row?.data || null);

      if (!row) {
        writeText('before-first-sync', JSON.stringify(local));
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

      if (isBusy()) { deferred = true; setStatus('idle'); return; } // pushed; apply after the session
      deferred = false;
      // Local changes made while this sync was in flight are merged in too,
      // and pushed by the follow-up sync.
      const now = clone(state);
      const final = merge(now, merged);
      const visible = (s) => stable({ trees: s.trees, srs: s.srs, settings: s.settings });
      const screenChanged = visible(final) !== visible(now);
      applySynced(final);
      if (stable(final) !== stable(merged)) pending = true;
      lastSynced = Date.now();
      writeText('last-sync', String(lastSynced));
      setStatus('idle');
      if (screenChanged && !quiet) onRemoteChange();
      return;
    }
    throw new Error('Too many devices syncing at once; will try again');
  } catch (e) {
    const msg = e?.message || String(e);
    if (navigator.onLine === false || /fetch|network/i.test(msg)) setStatus('offline');
    else setStatus('error', msg);
  }
}

/**
 * Sync now and wait for it (at most `timeoutMs`), unless the data was synced
 * less than `maxAge` ms ago. Used before a training session starts. Changes
 * that arrive are not announced: the caller redraws with them.
 */
export async function freshen({ timeoutMs = 5000, maxAge = 15000 } = {}) {
  if (!sb || !user || navigator.onLine === false) return;
  if (!running && !pending && !deferred && Date.now() - lastSynced < maxAge) return;
  quiet++;
  try {
    await Promise.race([syncNow(), new Promise((r) => setTimeout(r, timeoutMs))]);
  } finally {
    quiet--;
  }
}

/** Email a sign-in link (and a code, if the email template includes one). */
export async function sendCode(email) {
  const options = { shouldCreateUser: false };
  if (servedFromWeb()) options.emailRedirectTo = location.origin + location.pathname;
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
