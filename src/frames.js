// The pictures behind the take's ids.
//
// All of them are on the device; only a window of them is decoded in memory,
// so a long take fits on a phone. picture() never waits: while the full picture
// is being decoded it gives the thumbnail, and the next redraw has the real one.
import { S } from './state.js';
import * as store from './store.js';

const TH = 156;                      // thumbnail height, twice the tallest one drawn
const ROOM = ((navigator.deviceMemory || 4) >= 8 ? 260 : 120) * 1e6;   // bytes of decoded pictures
const SMALL = 240;                   // decoded thumbnails

// id → { w, h, small: {type, bytes}, stored, encoding }; bytes only until they are saved
const images = new Map();
const full = new Map(), thumbs = new Map();   // decoded, least recently used first
const loading = new Set(), gone = new Set();
let next = 1, bytes = 0;

let onThumb = () => {}, onTrouble = () => {}, onSaved = () => {};
export function onFrames(o) { ({ onThumb, onTrouble, onSaved } = o); }

export const size = (id) => images.get(id);
// pictures still being encoded: a slow phone may need a pause
export const unfinished = () => { let n = 0; for (const e of images.values()) if (e.encoding) n++; return n; };

// ------------------------------------------------------------------ in
// Takes the canvas over: the caller must not draw on it again.
export function add(canvas, lossless) {
  const id = next++, w = canvas.width, h = canvas.height;
  const t = document.createElement('canvas');
  t.width = Math.max(2, Math.round(w * TH / h)); t.height = TH;
  const x = t.getContext('2d', { alpha: false });
  x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, t.width, t.height);
  const e = { w, h, small: null, stored: false };
  e.encoding = Promise.all([encode(canvas, lossless ? 'image/png' : 'image/jpeg', .95), encode(t, 'image/jpeg', .8)])
    .then(([big, small]) => { Object.assign(e, big, { small, encoding: null }); });
  e.encoding.catch(() => {});        // seen by save()
  images.set(id, e); keepFull(id, canvas); keepThumb(id, t);
  return id;
}
async function encode(canvas, type, q) {
  const b = await new Promise((ok) => canvas.toBlob(ok, type, q));
  if (!b) throw new Error('The picture could not be encoded');
  return { type: b.type, bytes: await b.arrayBuffer() };
}

// ------------------------------------------------------------------ out
const weight = (p) => p.width * p.height * 4;
function keepFull(id, pic) {
  full.set(id, pic); bytes += weight(pic);
  for (const [k, p] of full) {
    if (bytes <= ROOM || full.size <= 6) break;
    if (images.get(k)?.encoding) continue;     // the only copy there is
    full.delete(k); bytes -= weight(p); p.close?.();
  }
}
function keepThumb(id, pic) {
  thumbs.set(id, pic);
  for (const [k, p] of thumbs) { if (thumbs.size <= SMALL) break; if (images.get(k)?.encoding) continue; thumbs.delete(k); p.close?.(); }
}
const touch = (m, id) => { const p = m.get(id); if (p) { m.delete(id); m.set(id, p); } return p; };
const decode = ({ type, bytes: b }) => createImageBitmap(new Blob([b], { type }));

function fetchFull(id) {
  const e = images.get(id);
  if (!e || full.has(id) || loading.has(id)) return;
  loading.add(id);
  (async () => {
    const rec = e.bytes ? e : await store.read(id);
    const pic = await decode(rec);
    if (images.has(id) && !full.has(id)) keepFull(id, pic); else pic.close();
  })().then(() => loading.delete(id), () => setTimeout(() => loading.delete(id), 1000));   // try again later
}
export function thumb(id) {
  const p = touch(thumbs, id), e = images.get(id);
  if (p || !e?.small || loading.has('t' + id)) return p;
  loading.add('t' + id);
  decode(e.small).then((pic) => { if (images.has(id)) { keepThumb(id, pic); onThumb(); } }, () => {}).finally(() => loading.delete('t' + id));
}
export function picture(id) {
  const p = touch(full, id);
  if (p) return p;
  fetchFull(id);
  return thumb(id);
}
// the picture as it is kept, { type, bytes }
export async function file(id) {
  const e = images.get(id);
  await e?.encoding;
  const f = e?.bytes ? { type: e.type, bytes: e.bytes } : await store.read(id);
  if (!f) throw Object.assign(new Error('Picture ' + id + ' is missing'), { name: 'NotReadableError' });
  return f;
}
export function ahead(ids) { for (const id of ids) fetchFull(id); }
export const ready = (id) => full.has(id);
// how many pictures of this size can be held at once
export const holds = (id) => { const e = images.get(id); return e ? Math.max(6, Math.floor(ROOM / weight({ width: e.w, height: e.h }))) : 6; };

// ------------------------------------------------------------------ saving
// The take and its new pictures go in together. While one save runs, the next
// one waits and takes everything that has happened since.
let dirty = false, running = false;
export function save() {
  const live = S.take.live();
  for (const [id, e] of images) if (!live.has(id)) {
    images.delete(id); if (e.stored) gone.add(id);
    const p = full.get(id), t = thumbs.get(id);
    if (p) { full.delete(id); bytes -= weight(p); p.close?.(); }
    if (t) { thumbs.delete(id); t.close?.(); }
  }
  if (S.save === 'off') return;      // nowhere to save
  dirty = true; S.save = 'busy';
  if (!running) run();
}
async function run() {
  running = true;
  while (dirty) {
    dirty = false;
    let drop = [];
    try {
      for (let w; (w = [...images.values()].filter((e) => e.encoding)).length;) await Promise.all(w.map((e) => e.encoding));
      if (S.save === 'off') break;
      const put = [...images].filter(([, e]) => !e.stored);
      drop = [...gone];
      await store.write({ take: S.take.toJSON(), put, drop });
      for (const [, e] of put) { e.stored = true; e.bytes = null; }
      for (const [id] of put) if (!images.has(id)) { gone.add(id); dirty = true; }   // deleted while it was being saved
      for (const id of drop) gone.delete(id);
      if (!dirty) { S.save = ''; onSaved(put.length); }
    } catch (e) {
      // Full, most likely. Make what room there is; the next change tries again.
      try { if (drop.length) { await store.write({ drop }); for (const id of drop) gone.delete(id); } } catch { /* still in `gone` */ }
      if (!dirty) { S.save = 'failed'; onTrouble(e); }
    }
  }
  running = false;
}

// ------------------------------------------------------------------ after a reload
// The saved take as plain data, or null. Pictures nothing names any more
// (the steps UNDO could still take back) go with the next save.
export async function restore() {
  await store.open();
  const { take, stored, thumbs: small } = await store.load();
  for (const [id, t] of small) images.set(id, { w: t.w, h: t.h, small: { type: t.type, bytes: t.bytes }, stored: true });
  next = Math.max(0, ...stored) + 1;
  for (const id of stored) if (!images.has(id)) gone.add(id);
  if (!take) return images.size ? { v: 1, number: 1, order: [...images.keys()].sort((a, b) => a - b), head: images.size - 1 } : null;
  return { ...take, order: take.order.filter((id) => images.has(id)) };
}
