// Everything this app keeps in the browser's localStorage, under one prefix:
//   v1                 the saved state (store.js)
//   device             a random id for this browser (store.js)
//   theme              light / dark choice (theme.js)
//   games              your fetched games (games.js)
//   lichess            the Lichess connection (lichess.js)
//   lichess-pending    a Lichess sign-in in progress (lichess.js)
//   last-sync          when this device last synced (sync.js)
//   before-first-sync  a copy of the data from just before the first sync (sync.js)
//   auth               the sync sign-in, written by the Supabase client (sync.js)
//
// Reads and writes never throw: storage can be blocked or full, and the app
// still works for this visit without it.

const PREFIX = 'chess-openings-trainer.';

/** The full localStorage key for one of the names above. */
export const storageKey = (name) => PREFIX + name;

export function readText(name) {
  try {
    return localStorage.getItem(PREFIX + name);
  } catch {
    return null;
  }
}

/** Store a string; `null` removes the item. Returns false when the browser refused. */
export function writeText(name, value) {
  try {
    if (value === null) localStorage.removeItem(PREFIX + name);
    else localStorage.setItem(PREFIX + name, value);
    return true;
  } catch {
    return false;
  }
}

/** The stored value parsed as JSON, or null when missing or unreadable. */
export function readJSON(name) {
  const text = readText(name);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Store a value as JSON; `null` removes the item. Returns false when the browser refused. */
export const writeJSON = (name, value) => writeText(name, value === null ? null : JSON.stringify(value));
