// Small helpers used across the app.

/**
 * A list of listeners: `on(fn)` adds one and returns a function that removes
 * it again; `emit(...args)` calls them all.
 */
export function emitter() {
  const listeners = new Set();
  return {
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    emit: (...args) => { for (const fn of listeners) fn(...args); },
  };
}

/** A deep copy of plain JSON data. */
export const clone = (x) => JSON.parse(JSON.stringify(x));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * True when the app is served from a web address rather than opened as a
 * downloaded file: only then can sign-in pages send you back to it.
 */
export const servedFromWeb = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
