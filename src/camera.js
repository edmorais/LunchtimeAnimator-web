// Where the picture comes from: a camera, or the built-in test card.
//
// A source has `picture` (anything drawImage takes), `width` and `height`.
import { S, set, setSetting } from './state.js';
import { size } from './frames.js';
import { attach, detach, resend } from './adjust.js';

const BARS = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];

class TestCard {
  constructor(w = 1280, h = 720) {
    this.picture = document.createElement('canvas');
    this.picture.width = this.width = w; this.picture.height = this.height = h;
    this.ctx = this.picture.getContext('2d', { alpha: false });
  }
  // colour bars, a grey ramp, and a disc that swings so there is something to animate
  update(ms) {
    const x = this.ctx, w = this.width, h = this.height, t = ms / 1000;
    BARS.forEach((c, i) => { x.fillStyle = c; x.fillRect(Math.floor(w * i / 7), 0, Math.ceil(w / 7), h * .74); });
    for (let i = 0; i < 12; i++) { const g = Math.round(i * 255 / 11); x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(Math.floor(w * i / 12), h * .74, Math.ceil(w / 12), h * .26); }
    const a = Math.sin(t * 1.1), cx = w * (.5 + .36 * a), cy = h * (.6 - .34 * Math.cos(a * 1.35)), r = h * .12;
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(cx, h * .735, r * .9, r * .16, 0, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.fillStyle = '#14171c'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r * .84, a * 6, a * 6 + Math.PI / 2); x.moveTo(cx, cy); x.arc(cx, cy, r * .84, a * 6 + Math.PI, a * 6 + Math.PI * 1.5); x.fill();
  }
}

const video = document.getElementById('cam');
const card = new TestCard();
const lens = { picture: video, get width() { return video.videoWidth; }, get height() { return video.videoHeight; } };
export let source = card;

// ------------------------------------------------------------------ the crop
// The middle of the picture, in the shape chosen: a phone held upright can shoot
// a wide film. Everything that shows or saves the live picture goes through here.
const RATIO = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '9:16': 9 / 16 };
const even = (n) => 2 * Math.floor(n / 2 + .01);          // video needs even sizes
export function cropped() {
  const { width: w, height: h } = source, r = RATIO[set.crop];
  if (!r || !w) return { x: 0, y: 0, w, h };
  const cw = Math.min(w, h * r), ch = cw / r;
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
}
// what a cropped frame should measure at the picture size chosen; null: as large as it comes
function wanted() {
  const r = RATIO[set.crop], n = Number(set.size);
  return r && n ? (r >= 1 ? [even(n * r), n] : [n, even(n / r)]) : null;
}
// the size of the frames being shot
export function frameSize() {
  const c = cropped(), o = wanted();
  if (set.crop === 'full' || !c.w) return { w: c.w, h: c.h };
  return o && c.w > o[0] ? { w: o[0], h: o[1] } : { w: even(c.w), h: even(c.h) };
}
export function drawLive(x, alpha = 1, mirror = false) {
  const { width: w, height: h } = x.canvas, c = cropped();
  if (!c.w) return;
  x.save();
  x.globalAlpha = alpha;
  if (mirror) { x.translate(w, 0); x.scale(-1, 1); }
  x.drawImage(source.picture, c.x, c.y, c.w, c.h, 0, 0, w, h);
  x.restore();
}

// How bright the live picture is, from 0 to 1, as light and not as the screen's values.
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
probe.canvas.width = 32; probe.canvas.height = 18;
export function brightness() {
  drawLive(probe);
  const d = probe.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += ((.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255) ** 2.2;
  return sum / (d.length / 4);
}

// ------------------------------------------------------------------ the camera
const SIZES = { 480: [640, 480], 720: [1280, 720], 1080: [1920, 1080], max: [9999, 9999] };   // asked for, not demanded
const WHY = {
  NotAllowedError: 'CAMERA BLOCKED. ALLOW IT IN THE BROWSER', SecurityError: 'CAMERA BLOCKED. ALLOW IT IN THE BROWSER',
  NotFoundError: 'NO CAMERA FOUND', NotReadableError: 'ANOTHER APP IS USING THE CAMERA', AbortError: 'ANOTHER APP IS USING THE CAMERA',
  NoCamera: 'THIS BROWSER GIVES NO CAMERA HERE',
};
let stream = null, turn = 0, lost = false, asked = [0, 0];
let changed = () => {}, say = () => {};
export function onCamera(o) { ({ changed, say } = o); }

const halt = (s) => { for (const t of s?.getTracks() || []) { t.onended = null; t.stop(); } };

function ask(id) {
  const [w, h] = SIZES[set.size];
  asked = [w, h];
  const v = { width: { ideal: w }, height: { ideal: h } };
  if (set.size !== 'max') v.frameRate = { ideal: 30 };
  if (id !== 'any') v.deviceId = { exact: id }; else v.facingMode = { ideal: 'environment' };   // a phone's back camera
  return navigator.mediaDevices.getUserMedia({ video: v, audio: false });
}

// A crop across the way the phone is held keeps a third of the picture, so ask
// for a larger one. `grow`: only if what there is doesn't do; turning the phone
// should change as little as possible.
const sizes = () => {
  const v = { width: { ideal: asked[0] }, height: { ideal: asked[1] } };
  if (set.size !== 'max') v.frameRate = { ideal: 30 };
  return v;
};
export async function tune(grow = false) {
  const { videoWidth: w, videoHeight: h } = video, o = wanted();
  if (!stream || !w) return;
  const want = SIZES[set.size].slice();
  if (o) {
    const k = Math.max(o[0] / w, o[1] / h);
    want[0] = Math.max(want[0], Math.ceil(Math.max(w, h) * k)); want[1] = Math.max(want[1], Math.ceil(Math.min(w, h) * k));
  }
  if (grow ? want[0] <= asked[0] && want[1] <= asked[1] : want.join() === asked.join()) return;
  asked = want;
  try { await stream.getVideoTracks()[0].applyConstraints(sizes()); } catch { /* it stays as it was, only less sharp */ }
  resend();                          // a new size may put exposure and focus back on automatic
}

export async function startCamera(id = set.cam) {
  const mine = ++turn;               // a later start or stop makes this one void
  halt(stream); stream = null; lost = false; detach();
  S.starting = true; changed();
  let got = null;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NoCamera' };
    try { got = await ask(id); }
    catch (e) {                      // that camera isn't here any more: take what there is
      if (id === 'any' || !['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e;
      if (mine === turn) got = await ask('any');
    }
    if (mine !== turn) return halt(got);
    video.srcObject = got;
    await video.play();
    while (mine === turn && !video.videoWidth) await new Promise((r) => setTimeout(r, 30));
    if (mine !== turn) return halt(got);
  } catch (e) {
    halt(got);
    if (mine !== turn) return;
    toCard();
    say(WHY[e.name] || 'THE CAMERA DID NOT START', true, 7000);
    return;
  }
  stream = got; source = lens;
  const track = got.getVideoTracks()[0];
  track.onended = () => { if (stream === got) { toCard(); lost = true; say('THE CAMERA WAS DISCONNECTED', true, 7000); } };
  S.camera = true; S.starting = false;
  S.camId = track.getSettings().deviceId || id;
  setSetting('cam', S.camId); setSetting('camOn', true); setSetting('card', false);
  S.source = 'CAMERA'; changed();
  tune(true).then(() => { if (mine === turn) attach(track, sizes); });
  await listCameras();               // only now does the browser tell their names
  if (mine !== turn) return;
  S.source = S.cams.find((c) => c.id === S.camId)?.name || 'CAMERA';
  changed();
}
function toCard() {
  halt(stream); stream = null; video.srcObject = null; detach();
  source = card; S.camera = S.starting = false; S.source = 'TEST CARD';
}
// `off`: the user's choice, so it stays off next time too
export function stopCamera(off = true) {
  turn++; toCard(); lost = false;
  if (off) setSetting('camOn', false);
  changed();
}

// Names as people know them: "camera2 0, facing back" → BACK CAMERA; no USB ids.
export function cameraNames(labels) {
  const names = labels.map((l, i) => {
    const side = /facing (back|front)/i.exec(l);
    return side ? side[1].toUpperCase() + ' CAMERA' : l.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim().toUpperCase() || `CAMERA ${i + 1}`;
  });
  return names.map((n, i) => { const same = names.slice(0, i).filter((m) => m === n).length; return same ? `${n} ${same + 1}` : n; });
}
export async function listCameras() {
  let d = [];
  try { d = (await navigator.mediaDevices.enumerateDevices()).filter((x) => x.kind === 'videoinput' && x.deviceId); } catch { /* none to show */ }
  const names = cameraNames(d.map((x) => x.label));
  S.cams = d.map((x, i) => ({ id: x.deviceId, name: names[i] }));
}

// Once, when the app opens: carry on with the camera if it was on, but only
// where that doesn't bring up the browser's question.
export async function resumeCamera() {
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    await listCameras();
    if (lost && !S.camera && !S.starting && S.cams.some((c) => c.id === set.cam)) startCamera();   // plugged in again
    changed();
  });
  video.addEventListener('resize', () => { tune(true); changed(); });      // the phone was turned
  document.addEventListener('visibilitychange', () => {   // phones may stop the picture in the background
    if (document.hidden || !stream) return;
    if (stream.getVideoTracks()[0].readyState === 'ended') startCamera(); else video.play().catch(() => {});
  });
  await listCameras(); changed();
  if (!set.camOn) return;
  try { if ((await navigator.permissions.query({ name: 'camera' })).state === 'granted') await startCamera(); } catch { /* can't tell: START asks */ }
}

// ------------------------------------------------------------------ pictures
// Every frame of a take has the shape of its first. Says what is wrong with
// the live picture, or ''.
export function shapeProblem() {
  const s = !S.take.empty && size(S.take.id(0)), f = frameSize();
  if (!s || !f.w) return '';
  const a = s.w / s.h, b = f.w / f.h, same = (p, q) => Math.abs(p / q - 1) < .012;
  if (same(a, b)) return '';
  const name = Object.keys(RATIO).find((k) => same(a, RATIO[k]));
  if (!name) return `THIS TAKE IS ${s.w}X${s.h}. CHANGE PICTURE SIZE`;
  return set.crop === 'full' && Math.abs(a * b - 1) < .05 ? `TURN THE PHONE BACK, OR SET CROP TO ${name}` : `THIS TAKE IS ${name}. SET CROP TO ${name}`;
}

// The live picture as a canvas of its own, at the take's size, and mirrored if
// the monitor is: what you see is what you get.
export function grab(mirror) {
  const s = (!S.take.empty && size(S.take.id(0))) || frameSize();
  const c = document.createElement('canvas');
  c.width = s.w; c.height = s.h;
  const x = c.getContext('2d', { alpha: false });
  x.imageSmoothingQuality = 'high';
  drawLive(x, 1, mirror);
  return c;
}
