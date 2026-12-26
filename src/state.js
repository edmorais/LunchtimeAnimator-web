// What the app is doing and how it is set. Settings are kept in the browser;
// the rest starts again with the page.
import { Take } from './take.js';

export const PREFIX = 'lunchtime-animator';     // never change: people would lose their work
const KEY = PREFIX + ':settings';

// every setting, its default and what it may be; anything else in storage is ignored
const SPEC = {
  tab: ['shoot', ['shoot', 'play', 'edit', 'camera', 'export']],
  sideTab: ['capture', ['capture', 'shoot', 'play', 'edit', 'camera', 'export']],     // the same, for a phone held sideways
  onion: ['1', ['0', '1', '3', 'diff']], mix: [45, 0, 100], exp: [1, [1, 2, 3]],
  timer: [0, [0, 2, 5, 10]], interval: [3, 0.5, 60],
  remote: [''],                      // the key or gamepad button that also captures, see remote.js
  fps: [12, [8, 12, 15, 24]], last: [12, 4, 48],
  loop: [false], ping: [false], autolive: [true],
  insert: ['end', ['end', 'head']],
  cam: ['any'], camOn: [false], card: [false],      // the camera last used, was it on, was the test card chosen
  crop: ['full', ['full', '16:9', '4:3', '1:1', '9:16']],
  size: ['720', ['480', '720', '1080', 'max']], mirror: [false], guides: [false], osd: [true],
  fmt: ['mp4', ['png', 'jpg', 'mp4']], dest: ['zip', ['zip', 'folder']], rate: ['med', ['low', 'med', 'high', 'custom']], mbps: [8, 1, 50],
  quality: ['high', ['high', 'lossless']], theme: ['auto', ['auto', 'dark', 'light', 'darkhc', 'lighthc']],
};
function valid(k, v) {
  const [d, a, b] = SPEC[k];
  if (typeof v !== typeof d) return false;
  return Array.isArray(a) ? a.includes(v) : typeof d !== 'number' || (v >= a && v <= b);
}

export const set = Object.fromEntries(Object.entries(SPEC).map(([k, s]) => [k, s[0]]));
try {
  const saved = JSON.parse(localStorage.getItem(KEY)) || {};
  if (!('theme' in saved)) saved.theme = { on: 'darkhc', off: 'dark' }[saved.contrast];      // as it was called before
  for (const k in saved) if (k in SPEC && valid(k, saved[k])) set[k] = saved[k];
} catch { /* a private window, or damaged storage: use the defaults */ }

// Returns false for a value the setting can't have. Text from the page's
// attributes is turned into the setting's own type.
export function setSetting(k, v) {
  if (!(k in SPEC)) return false;
  if (typeof SPEC[k][0] === 'number') v = Number(v);
  if (!valid(k, v)) return false;
  set[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(set)); } catch { /* not kept, still works */ }
  return true;
}
// The looks, in the order of the UI key. Until one is chosen it is DARK, or high
// contrast if the system asks for that, then light if it asks for that too.
// index.html does the same before the first paint.
export const THEMES = { dark: 'DARK', light: 'LIGHT', darkhc: 'DARK, HIGH CONTRAST', lighthc: 'LIGHT, HIGH CONTRAST' };
const asks = (q) => matchMedia(`(prefers-${q})`).matches;
export const themeAsked = () => (!asks('contrast: more') ? 'dark' : asks('color-scheme: light') ? 'lighthc' : 'darkhc');
export const theme = () => (set.theme === 'auto' ? themeAsked() : set.theme);
export function cycle(k) { const o = SPEC[k][1]; return o[(o.indexOf(set[k]) + 1) % o.length]; }

export const S = {
  mode: 'live',                      // live | review | play
  take: new Take(),
  flip: false,                       // FLIP held: show the last frame in place of the live picture
  lapse: false, lapsing: false,      // time-lapse chosen: CAPTURE starts it; and running
  lapseLeft: null,                   // seconds to its next frame, or null while it waits
  count: 0,                          // the self-timer: seconds left
  adjust: false,                     // the camera's adjustments are open
  ready: false,                      // the saved take is back; until then nothing may change it
  save: '',                          // '' all is saved | busy | failed | off: there is nowhere to save
  camera: false, starting: false,    // a camera is running, not the test card
  side: false,                       // the layout for a phone held sideways, see layout()
  cams: [], camId: '',               // [{ id, name }], and the one in use
  keyboard: false,                   // a letter was typed, so there is one
  update: false,                     // a new version is on the device, waiting
  mp4: null, exporting: false,       // can this browser make video? null: not known yet
  source: 'TEST CARD',
  msg: '', msgBad: false, msgCut: false, msgUntil: 0,     // bad: trouble; cut: the display has no room for all of it
};
