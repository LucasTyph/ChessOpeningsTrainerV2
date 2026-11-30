// Installing the website as an app. Chrome (and Edge) announce when the page
// can be installed; the event is kept so a button can open the install dialog.

let deferred = null;
const listeners = new Set();
const changed = () => { for (const fn of listeners) fn(); };

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own button instead of the browser's mini bar
    deferred = e;
    changed();
  });
  window.addEventListener('appinstalled', () => { deferred = null; changed(); });
}

export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** 'installed' (running as the app), 'available' (button can install), 'file' or 'manual'. */
export function installState() {
  if (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone) return 'installed';
  if (location.protocol === 'file:') return 'file';
  return deferred ? 'available' : 'manual';
}

/** Open the browser's install dialog. Resolves true when the app was installed. */
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  e.prompt();
  const { outcome } = await e.userChoice;
  changed();
  return outcome === 'accepted';
}

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
