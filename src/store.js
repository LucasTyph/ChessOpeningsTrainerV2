// Persistent app state (localStorage) + small helpers.

import { snapshot, stampChanges } from './merge.js';

const KEY = 'chess-openings-trainer.v1';
const DAY_MS = 86400000;
const ROLLOVER_HOURS = 4; // a "day" ends at 4am, like Anki

export const DEFAULT_SETTINGS = {
  newPerDay: 10,
  learnReps: 2,
  speed: 'normal',
  sound: true,
  volume: 0.6,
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
  };
}

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return blank();
  }
}

export const state = load();
let base = snapshot(state); // what was last saved, to see what changed

let treeVersion = 0;
export const getTreeVersion = () => treeVersion;
/** Call after any change to the move trees so derived cards are rebuilt. */
export const touchTrees = () => { treeVersion++; };

const saveListeners = new Set();
/** fn(changed) runs after every save; `changed` is false when nothing differed. */
export const onSave = (fn) => { saveListeners.add(fn); return () => saveListeners.delete(fn); };

function write() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function save() {
  const next = snapshot(state);
  const changed = stampChanges(state.meta, base, next);
  base = next;
  const ok = write();
  for (const fn of saveListeners) fn(changed);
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
const idleListeners = new Set();
export const isBusy = () => busy;
export function setBusy(b) {
  busy = b;
  if (!b) for (const fn of idleListeners) fn();
}
export const onIdle = (fn) => { idleListeners.add(fn); };

/** Day number in local time, rolling over at 4am. */
export function today() {
  const now = new Date();
  const local = now.getTime() - now.getTimezoneOffset() * 60000;
  return Math.floor((local - ROLLOVER_HOURS * 3600000) / DAY_MS);
}

export function daily() {
  const t = today();
  if (state.daily.day !== t) state.daily = { day: t, newCount: 0, extra: 0 };
  return state.daily;
}

export function countMoves(node) {
  let n = 0;
  const stack = [...node.children];
  while (stack.length) {
    const x = stack.pop();
    n++;
    for (const c of x.children) stack.push(c);
  }
  return n;
}
