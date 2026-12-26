// The monitor: live picture or frame, onion skin, guides, and the text over it.
import { S, set } from './state.js';
import { source, shapeProblem, frameSize, drawLive } from './camera.js';
import { picture, size, ready, ahead } from './frames.js';
import { pad, timecode } from './take.js';

const $ = (id) => document.getElementById(id);
const box = $('monitor'), cv = $('screen'), ctx = cv.getContext('2d', { alpha: false });
let diff = null;                     // scratch canvas for DIFF

const shown = () => (!S.take.empty && (S.mode !== 'live' || S.flip) ? S.take.id(S.take.head) : null);   // the frame on screen, or null for the live picture
export function aspect() {
  const id = shown(), s = (id !== null && size(id)) || frameSize();
  return s.w / s.h || 16 / 9;
}

// Fits the canvas into the monitor, in whole device pixels.
let fitted = '';
export function fit() {
  const w = box.clientWidth, h = box.clientHeight, a = aspect(), d = window.devicePixelRatio || 1;
  const key = [w, h, a, d].join();
  if (key === fitted || !w || !h) return;
  fitted = key;
  const pw = Math.min(w, h * a), ph = pw / a;
  cv.width = Math.max(1, Math.round(pw * d)); cv.height = Math.max(1, Math.round(ph * d));
  for (const el of [cv, $('osd')]) {
    el.style.width = pw + 'px'; el.style.height = ph + 'px';
    el.style.left = (w - pw) / 2 + 'px'; el.style.top = (h - ph) / 2 + 'px';
  }
  // LCD letters are sharp at multiples of 5 px
  $('osd').style.setProperty('--osd', (ph > 520 ? 20 : ph > 300 ? 15 : 10 * Math.max(1, Math.min(1.2, ph / 180))) + 'px');
  $('osd').classList.toggle('small', ph < 260 || pw < 300);
}

function put(img, alpha = 1, x = ctx) {
  const { width: w, height: h } = x.canvas;
  x.globalAlpha = alpha;
  x.drawImage(img, 0, 0, w, h);
  x.globalAlpha = 1;
}

function drawOnion() {
  const t = S.take, mix = set.mix / 100;
  if (set.onion === 'diff') {        // what changed since the last frame; the rest goes black
    const g = picture(t.id(t.head));
    if (!g || !ready(t.id(t.head))) return;      // the thumbnail would differ everywhere
    diff ||= document.createElement('canvas').getContext('2d', { alpha: false });
    if (diff.canvas.width !== cv.width || diff.canvas.height !== cv.height) { diff.canvas.width = cv.width; diff.canvas.height = cv.height; }
    drawLive(diff, 1, set.mirror);
    diff.globalCompositeOperation = 'difference';
    put(g, 1, diff);
    diff.globalCompositeOperation = 'source-over';
    put(diff.canvas, mix);
    return;
  }
  // frames were saved as seen, so ghosts line up without mirroring
  for (let i = 0; i < Number(set.onion); i++) {
    const g = t.head - i >= 0 && picture(t.id(t.head - i));
    if (g) put(g, mix * (1 - i * .3));
  }
}

function drawGuides() {
  const { width: w, height: h } = cv, u = Math.max(1, Math.round(w / 700));
  const lines = (style, width) => {
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath();
    for (const k of [1 / 3, 2 / 3]) { ctx.moveTo(w * k, 0); ctx.lineTo(w * k, h); ctx.moveTo(0, h * k); ctx.lineTo(w, h * k); }
    ctx.rect(w * .05, h * .05, w * .9, h * .9);
    ctx.moveTo(w / 2 - 12 * u, h / 2); ctx.lineTo(w / 2 + 12 * u, h / 2); ctx.moveTo(w / 2, h / 2 - 12 * u); ctx.lineTo(w / 2, h / 2 + 12 * u);
    ctx.stroke();
  };
  lines('rgba(0,0,0,.4)', 3 * u);    // a dark edge, so they show on a white set too
  lines('rgba(255,255,255,.7)', u);
}

let osdWas = '';
function drawOsd(now) {
  const t = S.take, small = $('osd').classList.contains('small'), osd = $('osd');
  // The last message; on a phone only trouble, or what the display cuts off.
  // Trouble shows even with TEXT off.
  const wrong = S.mode === 'live' && S.ready ? shapeProblem() : '', msg = now < S.msgUntil && (!small || S.msgCut || S.msgBad) ? S.msg : '';
  const bad = msg ? S.msgBad : !!wrong;
  osd.hidden = !set.osd && !bad;
  if (osd.hidden) return;
  const mode = S.mode === 'play' ? `PLAY ${set.fps} FPS` : S.flip && !t.empty ? 'LAST FRAME' : S.mode.toUpperCase();
  const tl = [mode];
  if (S.mode === 'live' && !small) {
    if (set.exp > 1) tl.push('ON ' + (set.exp === 2 ? 'TWOS' : 'THREES'));
    if (set.onion !== '0' && !t.empty) tl.push(`ONION ${set.onion.toUpperCase()} ${set.mix}%`);
  }
  if (S.lapse) tl.push(!S.lapsing ? 'LAPSE READY' : S.lapseLeft === null ? 'LAPSE WAITING' : `LAPSE ${S.lapseLeft.toFixed(1)}S`);
  const tr = small ? [] : [`F${pad(t.head + 1, 4)}/${pad(t.size, 4)}`, timecode(Math.max(0, t.head), set.fps)];
  const f = frameSize();
  const bl = msg || wrong ? [msg || wrong] : small ? [] : [`${S.source}  ${f.w}X${f.h}${set.mirror ? '  MIRROR' : ''}`];
  if (!set.osd) tl.length = tr.length = 0;
  const key = JSON.stringify([tl, tr, bl, bad]);
  if (key === osdWas) return;
  osdWas = key;
  $('osdBL').classList.toggle('bad', bad);
  for (const [id, lines] of [['osdTL', tl], ['osdTR', tr], ['osdBL', bl]])
    $(id).replaceChildren(...lines.map((s) => { const e = document.createElement('span'); e.textContent = s; return e; }));
}

let near = null;                     // whose neighbours have been read ahead
export function draw(now) {
  source.update?.(now);
  fit();
  const id = shown();
  if (id !== null) {
    const f = picture(id);
    if (f) put(f);                   // if not, what was there stays a moment longer
    if (id !== near) { near = id; const { head, order } = S.take; ahead([order[head - 1], order[head + 1], order[head + 2]]); }
  } else if (source.width) {
    drawLive(ctx, 1, set.mirror);
    if (set.onion !== '0' && !S.take.empty && !shapeProblem()) drawOnion();
  }
  if (set.guides && S.mode !== 'play') drawGuides();
  drawOsd(now);
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function flash() {
  $('flash').animate([{ opacity: calm.matches ? .25 : .85 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
}
