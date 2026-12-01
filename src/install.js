// Installing the website as an app. Chrome (and Edge) announce when the page
// can be installed; the event is kept so a button can open the install dialog.

import { emitter } from './util.js';

let deferred = null;
const changes = emitter();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own button instead of the browser's mini bar
    deferred = e;
    changes.emit();
  });
  window.addEventListener('appinstalled', () => { deferred = null; changes.emit(); });
}

export const onInstallChange = changes.on;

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
  changes.emit();
  return outcome === 'accepted';
}

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
