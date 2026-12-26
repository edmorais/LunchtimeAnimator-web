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

// Chrome on Android has no scale of temperatures, only Android's presets, though it
// gives a range (VideoCaptureCamera2.java). With AUTO it doesn't tell the temperature.
// Once one is asked for, it stays until the camera starts again: AUTO doesn't end it.
const PRESETS = [2850, 2950, 4250, 4600, 5000, 6000, 7000];
const presets = (c) => c.colorTemperature?.min === PRESETS[0] && c.colorTemperature.max === PRESETS.at(-1);
const nearest = (v) => PRESETS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
let stuck = false;

let track = null, cam = '', sizes = () => ({}), changed = () => {}, say = () => {}, restart = () => {};
let want = {}, before = {};          // what the user set, and what was there first
export function onAdjust(o) { ({ changed, say, restart } = o); }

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
const steps = (p, c) => p.id === 'colorTemperature' && presets(c);
const manual = (c, p) => !p.mode || !c[p.mode] || c[p.mode].includes('manual') || steps(p, c);
const automatic = (c, p) => !!c[p.mode]?.some((m) => m === 'continuous' || m === 'single-shot');
const usable = (c, p) => (p.onoff ? c[p.id] === true || (Array.isArray(c[p.id]) && c[p.id].includes(true)) : range(c[p.id]) && manual(c, p));
// It can stop changing, but not be set: white balance in Safari.
const holds = (c, p) => !!p.key && !range(c[p.id]) && automatic(c, p) && c[p.mode].includes('manual');
const auto = (p, s) => !!p.mode && !['manual', 'none', undefined].includes(want[p.mode] ?? s[p.mode]);

// ------------------------------------------------------------------ the rows to show
// A fader runs from 0 to 1000. Exposure time spans a thousand times and more, so
// its fader is logarithmic, as photographers count.
const curved = (p, c) => p.log && c.min > 0 && c.max / c.min > 20;
const toFader = (v, p, c, st) => Math.round(1000 * (st ? PRESETS.indexOf(nearest(v)) / (PRESETS.length - 1) : curved(p, c) ? Math.log(v / c.min) / Math.log(c.max / c.min) : (v - c.min) / (c.max - c.min)));
function fromFader(f, p, c, st) {
  if (st) return PRESETS[Math.round(f / 1000 * (PRESETS.length - 1))];
  const v = curved(p, c) ? c.min * (c.max / c.min) ** (f / 1000) : c.min + (c.max - c.min) * f / 1000;
  const by = c.step > 0 ? c.step : 0;
  return Math.max(c.min, Math.min(c.max, by ? Number((c.min + Math.round((v - c.min) / by) * by).toFixed(6)) : v));
}
export function rows() {
  const c = caps(), s = now(), out = [], missing = [];
  for (const p of PROPS) {
    if (holds(c, p)) { out.push({ id: p.id, name: 'AUTO ' + p.name.replace(' TIME', ''), onoff: true, on: auto(p, s) }); continue; }
    if (!usable(c, p)) { if (p.mode || p.id === 'zoom') missing.push(p.name); continue; }
    if (p.onoff) { out.push({ id: p.id, name: p.name, onoff: true, on: !!(want[p.id] ?? s[p.id]) }); continue; }
    const r = c[p.id], st = steps(p, c), v = want[p.id] ?? s[p.id] ?? r.min, a = auto(p, s);
    const got = st && !going && s[p.id] >= r.min ? s[p.id] : v;       // a phone may lack that preset, and take the nearest
    out.push({ id: p.id, name: p.name, at: toFader(Math.max(r.min, Math.min(r.max, v)), p, r, st), text: a ? 'AUTO' : got < r.min ? 'HELD' : p.show(got, r), auto: a,
      step: curved(p, r) ? 10 : st ? 1000 / (PRESETS.length - 1) * .999999 : Math.max(1, 1000 * (r.step || 0) / (r.max - r.min) * .999999),     // a hair less, or rounding could keep the last step out of reach
      key: !!p.key && automatic(c, p) && manual(c, p) });
  }
  return { rows: out, missing, changed: Object.keys(want).length > 0 };
}

// ------------------------------------------------------------------ to the camera
// applyConstraints() replaces everything asked before, so size and adjustments
// belong in one call; browsers that refuse the mixture get two.
let mixed = true, going = false, again = false;
async function put(values) {
  const c = caps(), st = presets(c) && values.colorTemperature !== undefined;
  // "manual" is a lock there, and a locked camera could ignore the new temperature
  if (st) { stuck = true; values = { ...values, ...(automatic(c, prop('colorTemperature')) ? { whiteBalanceMode: 'continuous' } : {}) }; }
  if (mixed) {
    const was = now();
    try {
      await track.applyConstraints({ ...sizes(), advanced: [values] });
      const is = now();              // a browser may also ignore them without a word
      if (!Object.keys(values).some((k) => typeof values[k] === 'number' && !(st && k === 'colorTemperature') && is[k] === was[k] && Math.abs(is[k] - values[k]) > (caps()[k]?.step || 0))) return;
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
  if (t === track && presets(caps()) && want.colorTemperature && now().whiteBalanceMode === 'continuous') {      // none of the presets is there
    delete want.colorTemperature; delete want.whiteBalanceMode; keep(); say('THIS CAMERA HAS ONLY AUTO WHITE BALANCE', true, 4000);
  }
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
  for (const q of PROPS) if (q.mode === p.mode && range(c[q.id]) && s[q.id] !== undefined && !(s[q.id] === 0 && c[q.id].min > 0)) v[q.id] = Math.max(c[q.id].min, Math.min(c[q.id].max, s[q.id]));
  return v;
}
export function move(id, f) {        // the fader; it takes the row off AUTO
  const p = prop(id), c = caps(), s = now();
  if (!track || !usable(c, p)) return;
  const v = fromFader(Number(f), p, c[id], steps(p, c));
  change({ ...(p.mode && c[p.mode] && auto(p, s) ? byHand(p, c, s) : {}), ...(p.mode && c[p.mode] ? { [p.mode]: 'manual' } : {}), [id]: v });
}
export function toggle(id) {         // the AUTO key, or a light
  const p = prop(id), c = caps(), s = now();
  if (!track || !(usable(c, p) || holds(c, p))) return;
  if (p.onoff) return change({ [id]: !(want[id] ?? s[id]) });
  if (auto(p, s)) {                                    // stay as it is now, and stop changing
    if (steps(p, c) && !c[p.mode].includes('manual')) return change({ [p.mode]: 'manual', [id]: 5000 });      // it can't; daylight, then
    return change(byHand(p, c, s));
  }
  for (const q of PROPS) if (q.mode === p.mode) delete want[q.id];
  const v = { [p.mode]: c[p.mode].includes('continuous') ? 'continuous' : 'single-shot' };
  if (!steps(p, c) || !stuck) return change(v);
  Object.assign(want, v); keep(); restart();
}
export function revert() {
  const v = { ...before };
  for (const p of PROPS) if (p.mode && p.mode in v && v[p.mode] !== 'manual') delete v[p.id];
  want = {}; before = {}; keep();
  if (track && stuck) return restart();
  if (track && Object.keys(v).length) send(v);
}

// ------------------------------------------------------------------ with the camera
// A camera has started. Chrome tells what it can do a moment later.
// It is known by its name: for privacy, a browser may give it a new id each time.
export async function attach(t, askedSizes) {
  track = t; cam = t.label || 'camera'; sizes = askedSizes; mixed = true; going = again = stuck = false;
  for (const ms of [400, 1500]) setTimeout(() => { if (t === track) changed(); }, ms);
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
