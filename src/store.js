// Persistent app state (localStorage) + small helpers.

import { snapshot, stampChanges } from './merge.js';
import { readJSON, writeJSON, readText, writeText } from './storage.js';
import { emitter } from './util.js';

const DAY_MS = 86400000;
const ROLLOVER_HOURS = 4; // a "day" ends at 4am, like Anki

const DEFAULT_SETTINGS = {
  newPerDay: 10,
  newCutoff: 1, // % of your games below which a line counts as uncommon, for the order of new moves
  learnReps: 2,
  speed: 'normal',
  sound: true,
  volume: 0.6,
  pieceSounds: 'sfx', // 'off' | 'sfx' | 'piano' (see sound.js)
  // game database for Explore and Gaps (when a Lichess account is connected)
  explorerDb: 'lichess', // 'lichess' | 'masters'
  ratings: [1600, 1800, 2000],
  speeds: ['blitz', 'rapid', 'classical'],
  gapShare: 5, // % of games from which an opponent reply counts as common
  gapReach: 1, // % of your games below which a line is not checked for gaps
  // your games, compared with the repertoire
  lichessUser: '',
  chesscomUser: '',
  gamesToCheck: 100,
};

function blank() {
  return {
    version: 2,
    trees: { white: { children: [] }, black: { children: [] } },
    srs: {},
    settings: { ...DEFAULT_SETTINGS },
    daily: { day: 0, newCount: 0, extra: 0 },
    lastLine: '', // the full line played most recently, so the next one differs
    meta: { t: {}, dead: {} }, // change times, for syncing (see merge.js)
    // answers per day, per device: { [day]: { [device]: { n, lr, lw, rr, rw } } }
    // n new moves learned; lr/lw learning answers right/wrong first time; rr/rw reviews
    history: {},
  };
}

function normalize(data) {
  const base = blank();
  if (!data || typeof data !== 'object') return base;
  const tree = (t) => (t && Array.isArray(t.children) ? t : { children: [] });
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  return {
    version: 2,
    trees: { white: tree(data.trees?.white), black: tree(data.trees?.black) },
    srs: obj(data.srs),
    settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
    daily: { ...base.daily, ...(data.daily || {}) },
    lastLine: typeof data.lastLine === 'string' ? data.lastLine : '',
    // Version 1 data has no change times; its items count as "changed at time 0".
    meta: { t: obj(data.meta?.t), dead: obj(data.meta?.dead) },
    history: obj(data.history),
  };
}

export const state = normalize(readJSON('v1'));
let base = snapshot(state); // what was last saved, to see what changed

let treeVersion = 0;
export const getTreeVersion = () => treeVersion;
/** Call after any change to the move trees so derived cards are rebuilt. */
export const touchTrees = () => { treeVersion++; };

const saved = emitter();
/** fn(changed) runs after every save; `changed` is false when nothing differed. */
export const onSave = saved.on;

const write = () => writeJSON('v1', state);

/** Save the state; returns false when the browser would not store it. */
export function save() {
  const next = snapshot(state);
  const changed = stampChanges(state.meta, base, next);
  base = next;
  const ok = write();
  saved.emit(changed);
  return ok;
}

/** Replace everything (backup restore, erase). Differences are recorded as changes now. */
export function replaceState(data) {
  const next = normalize(data);
  next.meta = state.meta;
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
  touchTrees();
  save();
}

/** Take a merged state from sync as-is, with its change times. */
export function applySynced(data) {
  const next = normalize(data);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
  base = snapshot(state);
  touchTrees();
  write();
}

export function exportState() {
  return JSON.stringify(state);
}

// Set while a training session runs, so sync does not swap data underneath it.
let busy = false;
const idle = emitter();
export const isBusy = () => busy;
export function setBusy(b) {
  busy = b;
  if (!b) idle.emit();
}
export const onIdle = idle.on;

/** Day number in local time, rolling over at 4am. */
export function today() {
  const now = new Date();
  const local = now.getTime() - now.getTimezoneOffset() * 60000;
  return Math.floor((local - ROLLOVER_HOURS * 3600000) / DAY_MS);
}

/** A Date in the middle of the given day number, for showing it. */
export function dayToDate(day) {
  const offset = new Date().getTimezoneOffset() * 60000;
  return new Date(day * DAY_MS + 12 * 3600000 + offset);
}

const HISTORY_DAYS = 400;
let deviceId = null;

/** A random id for this browser, so each device counts its own answers. */
function getDeviceId() {
  if (!deviceId) deviceId = readText('device');
  if (!deviceId) {
    deviceId = Math.random().toString(36).slice(2, 10);
    writeText('device', deviceId);
  }
  return deviceId;
}

/** Count an answer for today's statistics: kind is 'n', 'lr', 'lw', 'rr' or 'rw'. */
export function recordAnswer(kind) {
  const t = today();
  const h = state.history;
  const day = (h[t] ||= {});
  const mine = (day[getDeviceId()] ||= { n: 0, lr: 0, lw: 0, rr: 0, rw: 0 });
  mine[kind] = (mine[kind] || 0) + 1;
  for (const d of Object.keys(h)) if (Number(d) < t - HISTORY_DAYS) delete h[d];
}

export function daily() {
  const t = today();
  if (state.daily.day !== t) state.daily = { day: t, newCount: 0, extra: 0 };
  return state.daily;
}
