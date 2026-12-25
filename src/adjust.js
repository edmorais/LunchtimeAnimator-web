// Exposure, focus and the rest, where the browser and the camera allow it.
//
// What the user changes is kept for each camera and set again when it starts, so
// a reload in the middle of a take doesn't change the light in it.
import { PREFIX } from './state.js';

const pct = (v, c) => Math.round((v - c.min) / (c.max - c.min) * 100) + '%';
// `mode`: the property that says automatic or by hand; `key`: this row has the AUTO key
const PROPS = [
  { id: 'exposureTime', name: 'EXPOSURE TIME', mode: 'exposureMode', key: true, log: true, show: (v) => (v >= 5000 ? (v / 10000).toFixed(1) + ' S' : `1/${Math.round(10000 / v)} S`) },
  { id: 'iso', name: 'ISO', mode: 'exposureMode', show: (v) => String(Math.round(v)) },
  { id: 'exposureCompensation', name: 'AUTO EXPOSURE ±', show: (v) => (v > 0 ? '+' : '') + v.toFixed(1) },
  { id: 'colorTemperature', name: 'WHITE BALANCE', mode: 'whiteBalanceMode', key: true, show: (v) => Math.round(v) + ' K' },
  { id: 'focusDistance', name: 'FOCUS', mode: 'focusMode', key: true, show: pct },
  { id: 'zoom', name: 'ZOOM', show: (v, c) => (c.max <= 30 ? v.toFixed(1) + 'X' : pct(v, c)) },
  { id: 'brightness', name: 'BRIGHTNESS', show: pct }, { id: 'contrast', name: 'CONTRAST', show: pct },
  { id: 'saturation', name: 'SATURATION', show: pct }, { id: 'sharpness', name: 'SHARPNESS', show: pct },
  { id: 'torch', name: 'LIGHT', onoff: true },
];
const KEY = PREFIX + ':adjust';
let book = {};
try { book = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* none kept */ }

let track = null, cam = '', sizes = () => ({}), changed = () => {}, say = () => {};
let want = {}, before = {};          // what the user set, and what was there first
export function onAdjust(o) { ({ changed, say } = o); }

function keep() {
  const { torch, ...rest } = want;   // a light that comes on by itself would surprise
  delete book[cam];
  if (Object.keys(rest).length) book[cam] = { want: rest, before };
  for (const k of Object.keys(book).slice(0, -8)) delete book[k];
  try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* not kept, still works */ }
}

const caps = () => { try { return track?.getCapabilities?.() || {}; } catch { return {}; } };
const now = () => { try { return track?.getSettings?.() || {}; } catch { return {}; } };
const range = (c) => c && typeof c === 'object' && c.max > c.min;
const manual = (c, p) => !p.mode || !c[p.mode] || c[p.mode].includes('manual');
const usable = (c, p) => (p.onoff ? c[p.id] === true || (Array.isArray(c[p.id]) && c[p.id].includes(true)) : range(c[p.id]) && manual(c, p));
const auto = (p, s) => !!p.mode && !['manual', 'none', undefined].includes(want[p.mode] ?? s[p.mode]);

// ------------------------------------------------------------------ the rows to show
// A fader runs from 0 to 1000. Exposure time spans a thousand times and more, so
// its fader is logarithmic, as photographers count.
const curved = (p, c) => p.log && c.min > 0 && c.max / c.min > 20;
const toFader = (v, p, c) => Math.round(1000 * (curved(p, c) ? Math.log(v / c.min) / Math.log(c.max / c.min) : (v - c.min) / (c.max - c.min)));
function fromFader(f, p, c) {
  const v = curved(p, c) ? c.min * (c.max / c.min) ** (f / 1000) : c.min + (c.max - c.min) * f / 1000;
  const st = c.step > 0 ? c.step : 0;
  return Math.max(c.min, Math.min(c.max, st ? Number((c.min + Math.round((v - c.min) / st) * st).toFixed(6)) : v));
}
export function rows() {
  const c = caps(), s = now(), out = [], missing = [];
  for (const p of PROPS) {
    if (!usable(c, p)) { if (p.mode || p.id === 'zoom') missing.push(p.name); continue; }
    if (p.onoff) { out.push({ id: p.id, name: p.name, onoff: true, on: !!(want[p.id] ?? s[p.id]) }); continue; }
    const r = c[p.id], v = want[p.id] ?? s[p.id] ?? r.min, a = auto(p, s);
    out.push({ id: p.id, name: p.name, at: toFader(Math.max(r.min, Math.min(r.max, v)), p, r), text: a ? 'AUTO' : p.show(v, r), auto: a,
      step: curved(p, r) ? 10 : Math.max(1, 1000 * (r.step || 0) / (r.max - r.min) * .999999),     // a hair less, or rounding could keep the last step out of reach
      key: !!p.key && c[p.mode]?.includes('manual') && c[p.mode].some((m) => m === 'continuous' || m === 'single-shot') });
  }
  return { rows: out, missing, changed: Object.keys(want).length > 0 };
}

// ------------------------------------------------------------------ to the camera
// applyConstraints() replaces everything asked before, so size and adjustments
// belong in one call; browsers that refuse the mixture get two.
let mixed = true, going = false, again = false;
async function put(values) {
  if (mixed) {
    const was = now();
    try {
      await track.applyConstraints({ ...sizes(), advanced: [values] });
      const is = now();              // a browser may also ignore them without a word
      if (!Object.keys(values).some((k) => typeof values[k] === 'number' && is[k] === was[k] && Math.abs(is[k] - values[k]) > (caps()[k]?.step || 0))) return;
    } catch { /* it refuses the mixture */ }
    mixed = false;
  }
  await track.applyConstraints({ advanced: [values] });
}
async function send(values = want) {
  if (going) { again = true; return; }         // the last position of a fader is the one that counts
  going = true;
  const t = track;
  try {
    do { again = false; await put(values); values = want; } while (again && t === track && Object.keys(want).length);
  } catch {
    if (t === track) { say('THE CAMERA REFUSED THAT', true); again = false; want = Object.fromEntries(Object.entries(want).filter(([k, v]) => now()[k] === v)); keep(); }
  }
  going = false;
  changed();
}
function change(values) {
  const s = now();
  for (const k in values) if (!(k in before) && s[k] !== undefined) before[k] = s[k];
  Object.assign(want, values);
  keep(); send();
}
const prop = (id) => PROPS.find((p) => p.id === id);
// everything that goes with working by hand: the camera needs all of it at once
function byHand(p, c, s) {
  const v = { [p.mode]: 'manual' };
  for (const q of PROPS) if (q.mode === p.mode && range(c[q.id]) && s[q.id] !== undefined) v[q.id] = Math.max(c[q.id].min, Math.min(c[q.id].max, s[q.id]));
  return v;
}
export function move(id, f) {        // the fader; it takes the row off AUTO
  const p = prop(id), c = caps(), s = now();
  if (!track || !usable(c, p)) return;
  const v = fromFader(Number(f), p, c[id]);
  change({ ...(p.mode && c[p.mode] && auto(p, s) ? byHand(p, c, s) : {}), ...(p.mode && c[p.mode] ? { [p.mode]: 'manual' } : {}), [id]: v });
}
export function toggle(id) {         // the AUTO key, or a light
  const p = prop(id), c = caps(), s = now();
  if (!track || !usable(c, p)) return;
  if (p.onoff) return change({ [id]: !(want[id] ?? s[id]) });
  if (auto(p, s)) return change(byHand(p, c, s));      // stay as it is now, and stop changing
  for (const q of PROPS) if (q.mode === p.mode) delete want[q.id];
  change({ [p.mode]: c[p.mode].includes('continuous') ? 'continuous' : 'single-shot' });
}
export function revert() {
  const v = { ...before };
  for (const p of PROPS) if (p.mode && p.mode in v && v[p.mode] !== 'manual') delete v[p.id];
  want = {}; before = {}; keep();
  if (track && Object.keys(v).length) send(v);
}

// ------------------------------------------------------------------ with the camera
// A camera has started. Chrome tells what it can do a moment later.
// It is known by its name: for privacy, a browser may give it a new id each time.
export async function attach(t, askedSizes) {
  track = t; cam = t.label || 'camera'; sizes = askedSizes; mixed = true; going = again = false;
  want = { ...book[cam]?.want }; before = { ...book[cam]?.before };
  if (!Object.keys(want).length) return;
  for (let i = 0; i < 12 && t === track; i++) {
    const c = caps();
    if (Object.keys(want).every((k) => k in c)) return void send();
    await new Promise((r) => setTimeout(r, 200));
  }
}
export function detach() { track = null; want = {}; before = {}; }
export function resend() { if (track && Object.keys(want).length) send(); }      // the size has changed
