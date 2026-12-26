// Installing the app, and changing to a new version. The service worker, which
// keeps the app on the device, is pwa-src/sw.js.
import { S } from './state.js';

const $ = (id) => document.getElementById(id);
let changed = () => {}, say = () => {};
export function onInstall(o) { ({ changed, say } = o); }

// ------------------------------------------------------------------ install
// Chrome and Edge hand over an event that opens their own window. Safari has
// only a menu, so there the key explains it. Elsewhere there is no key.
const asApp = matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay), (display-mode: fullscreen)');
const inApp = () => asApp.matches || navigator.standalone === true;
const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;      // how an iPad presents itself
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || touchMac;
const safari = /Macintosh.*Version\/.*Safari/.test(navigator.userAgent) && !ios;
let offer = null, done = false;

export const canInstall = () => !done && !inApp() && window.top === window && !!(offer || ios || safari);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; changed(); });
addEventListener('appinstalled', () => { done = true; offer = null; say('INSTALLED. OPEN IT FROM YOUR APPS', false, 5000); });
asApp.addEventListener('change', () => changed());

export async function install() {
  if (!canInstall()) return;
  if (!offer) {
    $('instHow').textContent = ios ? 'In Safari, tap Share, then Add to Home Screen. Share may be inside the ••• menu.' : 'In Safari’s File menu, choose Add to Dock.';
    return $('install').showModal();
  }
  const e = offer;
  offer = null;                      // it works only once; the browser sends another
  try {
    e.prompt();
    if ((await e.userChoice).outcome !== 'accepted') say('NOT INSTALLED');
  } catch (err) { console.warn('Install:', err); say('THE BROWSER DID NOT INSTALL IT', true); }
  changed();
}

// ------------------------------------------------------------------ offline, and new versions
const sw = navigator.serviceWorker;
let reg = null, going = false;

// A version that came last time is put in place now, before anything is open.
// True: the page is about to load again.
export async function takeUpdate() {
  try {
    const w = sw && (await sw.getRegistration())?.waiting;
    if (!w || !sw.controller) return false;
    const over = new Promise((ok) => { sw.addEventListener('controllerchange', () => ok(true), { once: true }); setTimeout(() => ok(false), 3000); });
    w.postMessage('go');
    if (!await over) return false;
    location.reload();
    return true;
  } catch { return false; }
}
// One that comes while the app is in use waits for the UPDATE key.
export async function startOffline() {
  if (!sw) return;
  sw.addEventListener('controllerchange', () => { if (going) location.reload(); });
  const look = () => {
    if (!reg.waiting || !sw.controller || S.update) return;
    S.update = true;
    if (!S.lapsing && !S.exporting) say('NEW VERSION READY. PRESS UPDATE', false, 6000);
    changed();
  };
  try {
    reg = await sw.register('sw.js', { updateViaCache: 'none' });
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') look(); }); });
    look();
  } catch (e) { return console.warn('Offline:', e); }
  // an installed app may stay open for days, and the browser looks only when it opens
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 36e5) { last = Date.now(); reg.update().catch(() => {}); } });
}
export function update() {
  if (S.lapsing) return say('STOP THE TIME-LAPSE FIRST');
  if (S.save === 'busy' || S.exporting) return say('STILL SAVING. TRY AGAIN');
  if (!reg?.waiting) return location.reload();
  going = true; reg.waiting.postMessage('go');
}
