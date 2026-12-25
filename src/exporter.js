// Makes the files: an image sequence as a ZIP or in a folder, or an MP4.
// Nothing leaves the device.
//
// `job` is { stopped, progress(done, of) }. Setting job.stopped ends the work at
// the next frame with a Stopped error.
import { file, size } from './frames.js';
import { Zip } from './zip.js';
import { toI420, SPACE } from './yuv.js';
import { takeName, frameName, notes, videoSize } from './plan.js';

export class Stopped extends Error {}
const go = (job) => { if (job.stopped) throw new Stopped(); };

// ------------------------------------------------------------------ pictures
async function decode(id) { const f = await file(id); return createImageBitmap(new Blob([f.bytes], { type: f.type })); }

// A picture kept in that format goes out as it is, without a second compression.
async function encoded(id, fmt) {
  const f = await file(id), type = fmt === 'png' ? 'image/png' : 'image/jpeg';
  if (f.type === type) return new Uint8Array(f.bytes);
  const pic = await decode(id), c = document.createElement('canvas');
  c.width = pic.width; c.height = pic.height;
  c.getContext('2d', { alpha: false }).drawImage(pic, 0, 0);
  pic.close();
  const b = await new Promise((ok) => c.toBlob(ok, type, .95));
  if (!b || b.type !== type) throw new Error('A picture could not be encoded');
  return new Uint8Array(await b.arrayBuffer());
}
async function sequence({ order, fps, number, fmt }, job, put) {
  for (let i = 0; i < order.length; i++) {
    go(job);
    await put(frameName(i, fmt), order[i]);
    job.progress(i + 1, order.length);
  }
  const s = size(order[0]);
  return new TextEncoder().encode(notes({ number, frames: order.length, fps, w: s.w, h: s.h, fmt }));
}

export async function zip(what, job) {
  const z = new Zip(), dir = takeName(what.number) + '/', made = new Map();
  const text = await sequence(what, job, async (name, id) => {
    if (!made.has(id)) made.set(id, Zip.file(await encoded(id, what.fmt)));
    z.add(dir + name, made.get(id));
  });
  z.add(dir + 'take.txt', Zip.file(text));
  return z.finish();
}

// Always into a new folder: frames left from an earlier, longer export would
// end up in the film.
export async function folder(what, job, root) {
  let name = takeName(what.number), n = 1;
  for (;; name = `${takeName(what.number)}_${++n}`) {
    try { await root.getDirectoryHandle(name); } catch (e) { if (e.name === 'NotFoundError') break; if (e.name !== 'TypeMismatchError') throw e; }
  }
  const dir = await root.getDirectoryHandle(name, { create: true });
  const write = async (file, data) => { const w = await (await dir.getFileHandle(file, { create: true })).createWritable(); try { await w.write(data); await w.close(); } catch (e) { w.abort().catch(() => {}); throw e; } };
  let last = null, data = null;
  const text = await sequence(what, job, async (file, id) => {
    if (id !== last) { data = await encoded(id, what.fmt); last = id; }
    await write(file, data);
  });
  await write('take.txt', text);
  return name;
}

// ------------------------------------------------------------------ video
// Can this browser make an MP4 at all? Asked without loading the library.
export async function canVideo() {
  try {
    for (const codec of ['avc1.640028', 'avc1.42001f']) if ((await VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 4e6, framerate: 12 })).supported) return true;
  } catch { /* no encoder */ }
  return false;
}

export async function video({ order, fps, mbps }, job) {
  const mb = await import('./vendor/mediabunny.js'), s = size(order[0]), tried = new Set();
  let why = null;
  for (const long of [Infinity, 3840, 1920, 1280]) {
    const { w, h } = videoSize(s, long);
    if (tried.has(w + 'x' + h)) continue;
    tried.add(w + 'x' + h);
    for (const hardwareAcceleration of ['no-preference', 'prefer-software']) {
      go(job);
      const how = { bitrate: mbps * 1e6, latencyMode: 'quality', hardwareAcceleration };
      if (!await mb.canEncodeVideo('avc', { width: w, height: h, frameRate: fps, ...how }).catch(() => false)) continue;
      try { return { blob: await encode(mb, { order, fps, w, h, how }, job), w, h, smaller: w < s.w - 1 }; }
      catch (e) { if (e instanceof Stopped) throw e; console.warn('Encoder:', w, h, hardwareAcceleration, e); why = e; }    // the next one may do
    }
  }
  throw Object.assign(new Error('No encoder'), { name: 'NoEncoder', cause: why });
}
async function encode(mb, { order, fps, w, h, how }, job) {
  const c = document.createElement('canvas'), x = c.getContext('2d', { alpha: false, willReadFrequently: true }), parts = [];
  c.width = w; c.height = h; x.imageSmoothingQuality = 'high';
  let at = 0, packets = 0, last = null, data = null;
  const out = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),     // the index comes first, so players can start at once
    target: new mb.StreamTarget(new WritableStream({ write({ data, position }) {
      if (position !== at) throw new Error('The file came out of order');
      parts.push(new Blob([data])); at += data.length;
    } })),
  });
  const src = new mb.VideoSampleSource({ codec: 'avc', keyFrameInterval: 1, ...how, onEncodedPacket: () => { packets++; job.progress(Math.min(packets, order.length), order.length); } });
  out.addVideoTrack(src, { frameRate: fps });
  try {
    await out.start();
    for (let i = 0; i < order.length; i++) {
      go(job);
      if (order[i] !== last) { const pic = await decode(last = order[i]); x.drawImage(pic, 0, 0, w, h); pic.close(); data = toI420(x.getImageData(0, 0, w, h).data, w, h); }
      const v = new mb.VideoSample(data, { format: 'I420', codedWidth: w, codedHeight: h, timestamp: i / fps, duration: 1 / fps, colorSpace: SPACE });
      try { await src.add(v); } finally { v.close(); }
    }
    go(job);
    await out.finalize();
  } catch (e) { await out.cancel().catch(() => {}); throw e; }
  if (packets !== order.length) throw new Error(`The encoder gave ${packets} of ${order.length} frames`);     // some phones drop frames without a word
  return new Blob(parts, { type: 'video/mp4' });
}
