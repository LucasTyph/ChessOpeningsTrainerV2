// Light and dark theme. The choice ('auto', 'light' or 'dark') is kept per
// device, since a phone and a computer are often set up differently; 'auto'
// follows the system setting.

const KEY = 'chess-openings-trainer.theme';
const COLORS = { light: '#f4f1ea', dark: '#1a1815' }; // page background, for the browser bar
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const listeners = new Set();

export function themePref() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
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
  meta.content = COLORS[t];
  for (const fn of listeners) fn(t);
}

export function setThemePref(pref) {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch { /* storage blocked: still switch for this visit */ }
  applyTheme();
}

/** Flip between light and dark (from whatever is showing now). */
export const toggleTheme = () => setThemePref(resolvedTheme() === 'dark' ? 'light' : 'dark');

export const onThemeChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

if (media) media.addEventListener?.('change', () => { if (themePref() === 'auto') applyTheme(); });
