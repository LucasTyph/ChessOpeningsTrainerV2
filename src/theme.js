// Light and dark theme. The choice ('auto', 'light' or 'dark') is kept per
// device, since a phone and a computer are often set up differently; 'auto'
// follows the system setting.

import { readText, writeText } from './storage.js';
import { emitter } from './util.js';

/** Page background per theme, for the browser bar (and build.mjs). Matches --bg in style.css. */
export const THEME_COLORS = { light: '#f4f1ea', dark: '#1a1815' };
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const changes = emitter();

export function themePref() {
  const v = readText('theme');
  return v === 'light' || v === 'dark' ? v : 'auto';
}

export const resolvedTheme = () => {
  const p = themePref();
  return p === 'auto' ? (media && media.matches ? 'dark' : 'light') : p;
};

export function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = THEME_COLORS[t];
  changes.emit(t);
}

/** Storage may be blocked; the theme still switches for this visit. */
export function setThemePref(pref) {
  writeText('theme', pref === 'auto' ? null : pref);
  applyTheme();
}

/** Flip between light and dark (from whatever is showing now). */
export const toggleTheme = () => setThemePref(resolvedTheme() === 'dark' ? 'light' : 'dark');

export const onThemeChange = changes.on;

if (media) media.addEventListener?.('change', () => { if (themePref() === 'auto') applyTheme(); });
