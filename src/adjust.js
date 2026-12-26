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

// Without automatic exposure, Chrome on Android sets no ISO unless it is told one, and
// the picture is black. Nor does it say which the camera used. So one is tried, and
// meter() corrects it until the picture is as bright as before.
const ISO = 400, TIME = 166;         // where to begin when the camera doesn't tell: 1/60 s

let track = null, cam = '', sizes = () => ({}), changed = () => {}, say = () => {}, restart = () => {}, look = () => 0;
let want = {}, before = {};          // what the user set, and what was there first
export function onAdjust(o) { ({ changed, say, restart, look } = o); }

function keep() {
  const { torch, ...rest } = want;   // a light that comes on by itself would surprise
  delete book[cam];
  if (Object.keys(rest).length) book[cam] = { v: 2, want: rest, before };
  for (const k of Object.keys(book).slice(0, -8)) delete book[k];
  try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* not kept, still works */ }
}

function caps() {
  let c;
  try { c = track?.getCapabilities?.() || {}; } catch { return {}; }
  // A phone's sensor can do 30 seconds, but then the live picture stands still.
  const t = c.exposureTime;
  return presets(c) && t?.max > 5000 ? { ...c, exposureTime: { min: Math.max(1, t.min), max: 5000, step: t.step } } : c;
}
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
  return fit(curved(p, c) ? c.min * (c.max / c.min) ** (f / 1000) : c.min + (c.max - c.min) * f / 1000, c);
}
function fit(v, c) {                 // the nearest value the camera takes
  const by = c.step > 0 ? c.step : 0;
  return Math.max(c.min, Math.min(c.max, by ? Number((c.min + Math.round((v - c.min) / by) * by).toFixed(6)) : v));
}
const START = { exposureTime: TIME, iso: ISO };
export function rows() {
  const c = caps(), s = now(), out = [], missing = [];
  for (const p of PROPS) {
    if (holds(c, p)) { out.push({ id: p.id, name: 'AUTO ' + p.name.replace(' TIME', ''), onoff: true, on: auto(p, s) }); continue; }
    if (!usable(c, p)) { if (p.mode || p.id === 'zoom') missing.push(p.name); continue; }
    if (p.onoff) { out.push({ id: p.id, name: p.name, onoff: true, on: !!(want[p.id] ?? s[p.id]) }); continue; }
    const r = c[p.id], st = steps(p, c), a = auto(p, s);
    let v = want[p.id] ?? s[p.id] ?? r.min;
    if (p.id in START && v < r.min) v = START[p.id];     // not told: a fader at the end of its way would begin in the dark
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
let mixed = true, going = false, again = false, next = null;
async function put(values) {
  const t = track, c = caps(), st = presets(c) && values.colorTemperature !== undefined;
  // "manual" is a lock there, and a locked camera could ignore the new temperature
  if (st) { stuck = true; values = { ...values, ...(automatic(c, prop('colorTemperature')) ? { whiteBalanceMode: 'continuous' } : {}) }; }
  if (mixed) {
    const was = now();
    try {
      await t.applyConstraints({ ...sizes(), advanced: [values] });
      const is = now();              // a browser may also ignore them without a word
      if (!Object.keys(values).some((k) => typeof values[k] === 'number' && !(st && k === 'colorTemperature') && is[k] === was[k] && Math.abs(is[k] - values[k]) > (caps()[k]?.step || 0))) return;
    } catch { /* it refuses the mixture */ }
    if (t !== track) return;         // another camera has started meanwhile
    mixed = false;
  }
  await t.applyConstraints({ advanced: [values] });
}
// A camera that has just started is still finding its colours: a lock now would
// keep wrong ones. Until it has settled, everything else is sent without it.
let settled = 0, waiting = 0;
const settle = () => { settled = performance.now() + 2500; clearTimeout(waiting); waiting = 0; };
function calm(values) {
  const early = settled - performance.now(), p = prop('colorTemperature');
  if (early <= 0 || values[p.mode] !== 'manual' || values[p.id] !== undefined) return values;
  const { [p.mode]: _, ...rest } = values, t = track;
  waiting ||= setTimeout(() => { waiting = 0; if (t === track && want[p.mode] === 'manual') send(); }, early + 20);
  return rest;
}
async function send(values = want) {
  // the last position of a fader is the one that counts; REVERT's values are not `want`
  if (going) { again = true; next = values === want ? null : values; return; }
  values = calm(values);
  if (!Object.keys(values).length) return;
  going = true;
  const t = track;
  try {
    do { again = false; await put(values); values = calm(next || want); next = null; } while (again && t === track && Object.keys(values).length);
  } catch {
    if (t === track) { say('THE CAMERA REFUSED THAT', true); again = false; want = Object.fromEntries(Object.entries(want).filter(([k, v]) => now()[k] === v)); keep(); }
  }
  if (t !== track) return;
  going = false;
  if (presets(caps()) && want.colorTemperature && now().whiteBalanceMode === 'continuous') {      // none of the presets is there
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
  if (p.mode === 'exposureMode' && presets(c)) {      // what it tells is old; it keeps the time by itself, and says it afterwards
    if (range(c.iso)) v.iso = fit(ISO, c.iso);
    return v;
  }
  for (const q of PROPS) if (q.mode === p.mode && range(c[q.id]) && s[q.id] !== undefined && !(s[q.id] === 0 && c[q.id].min > 0)) v[q.id] = Math.max(c[q.id].min, Math.min(c[q.id].max, s[q.id]));
  return v;
}

// ------------------------------------------------------------------ as bright as before
// After AUTO, `free` are the properties meter() may change: the ones the user hasn't set.
let metering = null;
const MANUAL = 'exposureMode';
async function meter(id, aim) {
  const t = track, c = caps(), m = metering = { free: ['iso', 'exposureTime'].filter((k) => k !== id && range(c[k])), left: 7 };
  const live = () => t === track && m === metering && want[MANUAL] === 'manual', nap = (ms) => new Promise((r) => setTimeout(r, ms));
  while (going && live()) await nap(20);
  if (live() && range(c.exposureTime) && want.exposureTime === undefined) {
    const is = now().exposureTime;
    want.exposureTime = fit(is > 0 ? is : TIME, c.exposureTime);
    keep(); send();
  }
  let is = aim;
  while (m.left-- > 0) {
    await nap(450 + (want.exposureTime || 0) / 4);     // some frames on
    while (going && live()) await nap(20);
    if (!live()) return;
    is = look();
    let k = aim / Math.max(is, .0005);
    if (aim < .002 || (k > .85 && k < 1.18)) break;
    k = Math.max(1 / 8, Math.min(8, k));
    const was = { ...want };
    for (const q of m.free) {        // the ISO first; what it can't do is left to the time
      const from = want[q] ?? START[q];
      want[q] = fit(from * k, c[q]);
      k *= from / want[q];
    }
    if (m.free.every((q) => want[q] === was[q])) break;
    keep(); send();
  }
  if (!live()) return;
  metering = null;
  if (aim < .01 || is > aim * .08) return changed();
  if (id) return say('TOO DARK. RAISE ISO, OR A LONGER TIME', true, 5000);
  for (const q of PROPS) if (q.mode === MANUAL) delete want[q.id];      // it can't hold: better a picture that changes than none
  want[MANUAL] = 'continuous'; keep(); send(); say('THIS CAMERA HAS ONLY AUTO EXPOSURE', true, 5000);
}
export function move(id, f) {        // the fader; it takes the row off AUTO
  const p = prop(id), c = caps(), s = now();
  if (!track || !usable(c, p)) return;
  const v = fromFader(Number(f), p, c[id], steps(p, c));
  const first = p.mode && c[p.mode] && auto(p, s), aim = first && p.mode === MANUAL ? look() : 0;
  if (metering && p.mode === MANUAL) { metering.free = metering.free.filter((k) => k !== id); metering.left = 7; }
  change({ ...(first ? byHand(p, c, s) : {}), ...(p.mode && c[p.mode] ? { [p.mode]: 'manual' } : {}), [id]: v });
  if (first && p.mode === MANUAL) meter(id, aim);
}
export function toggle(id) {         // the AUTO key, or a light
  const p = prop(id), c = caps(), s = now();
  if (!track || !(usable(c, p) || holds(c, p))) return;
  if (p.onoff) return change({ [id]: !(want[id] ?? s[id]) });
  settled = 0;                                         // the user has seen the colours
  if (auto(p, s)) {                                    // stay as it is now, and stop changing
    if (steps(p, c) && !c[p.mode].includes('manual')) return change({ [p.mode]: 'manual', [id]: 5000 });      // it can't; daylight, then
    const aim = p.mode === MANUAL ? look() : 0;
    change(byHand(p, c, s));
    if (p.mode === MANUAL) meter('', aim);
    return;
  }
  if (p.mode === MANUAL) metering = null;
  for (const q of PROPS) if (q.mode === p.mode) delete want[q.id];
  const v = { [p.mode]: c[p.mode].includes('continuous') ? 'continuous' : 'single-shot' };
  if (!steps(p, c) || !stuck) return change(v);
  Object.assign(want, v); keep(); restart();
}
export function revert() {
  const v = { ...before };
  for (const p of PROPS) if (p.mode && p.mode in v && v[p.mode] !== 'manual') delete v[p.id];
  want = {}; before = {}; metering = null; keep();
  if (track && stuck) return restart();
  if (track && Object.keys(v).length) send(v);
}

// ------------------------------------------------------------------ with the camera
// A camera has started. Chrome tells what it can do a moment later.
// It is known by its name: for privacy, a browser may give it a new id each time.
export async function attach(t, askedSizes) {
  track = t; cam = t.label || 'camera'; sizes = askedSizes; mixed = true; going = again = stuck = false; next = metering = null; settle();
  for (const ms of [400, 1500]) setTimeout(() => { if (t === track) changed(); }, ms);
  want = { ...book[cam]?.want }; before = { ...book[cam]?.before };
  if (!Object.keys(want).length) return;
  for (let i = 0; i < 12 && t === track; i++) {
    const c = caps();
    // The first versions kept a false 2850 K, and no ISO: on those phones, begin again with both.
    if (book[cam]?.v !== 2 && presets(c)) {
      for (const o of [want, before]) for (const p of PROPS) if (p.mode && p.mode !== 'focusMode') { delete o[p.id]; delete o[p.mode]; }
      keep();
      if (!Object.keys(want).length) return changed();
    }
    if (Object.keys(want).every((k) => k in c)) return void send();
    await new Promise((r) => setTimeout(r, 200));
  }
}
export function detach() { track = null; want = {}; before = {}; metering = null; }
export function resend() { settle(); if (track && Object.keys(want).length) send(); }      // the size has changed
