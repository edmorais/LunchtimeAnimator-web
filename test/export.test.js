import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Zip, crc32 } from '../src/zip.js';
import { toI420 } from '../src/yuv.js';
import { takeName, frameName, bitrate, bytes, videoSize, notes } from '../src/plan.js';

test('the checksum is the one ZIP files use', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926));
test('a ZIP too large for the plain format is refused, not written wrong', () => {
  const z = new Zip(); z.add('a', { data: new Blob([]), size: 3e9, crc: 0 });
  assert.throws(() => z.add('b', { data: new Blob([]), size: 2e9, crc: 0 }), RangeError);
});
test('the ZIP is as long as its index says', async () => {
  const z = new Zip(new Date(2026, 0, 2, 3, 4, 6)), f = Zip.file(new Uint8Array([1, 2, 3])); z.add('é/1', f); z.add('é/2', f);
  const b = new Uint8Array(await z.finish().arrayBuffer()), v = new DataView(b.buffer), e = b.length - 22;
  assert.equal(v.getUint32(e, true), 0x06054b50); assert.equal(v.getUint16(e + 10, true), 2); assert.equal(v.getUint32(e + 12, true) + v.getUint32(e + 16, true), e);
  assert.equal(v.getUint32(v.getUint32(e + 16, true), true), 0x02014b50);
});
test('names are LunchBox’s', () => { assert.equal(takeName(7), 'take_007'); assert.equal(frameName(0, 'png'), 'frame_0001.png'); assert.equal(frameName(11999, 'jpg'), 'frame_12000.jpg'); });
test('video sizes are even and keep the shape', () => {
  assert.deepEqual(videoSize({ w: 1280, h: 720 }), { w: 1280, h: 720 }); assert.deepEqual(videoSize({ w: 641, h: 481 }), { w: 640, h: 480 });
  assert.deepEqual(videoSize({ w: 4000, h: 3000 }, 1920), { w: 1920, h: 1440 }); assert.deepEqual(videoSize({ w: 720, h: 1280 }, 1920), { w: 720, h: 1280 });
});
test('the bitrate grows with quality, size and speed, and CUSTOM is taken as it is', () => {
  const hd = { w: 1280, h: 720 }, r = (s, f, q) => bitrate(s, f, q, 33);
  assert.ok(r(hd, 12, 'low') < r(hd, 12, 'med') && r(hd, 12, 'med') < r(hd, 12, 'high')); assert.ok(r(hd, 12, 'med') < r({ w: 1920, h: 1080 }, 12, 'med')); assert.ok(r(hd, 12, 'med') < r(hd, 24, 'med'));
  assert.equal(r(hd, 12, 'custom'), 33); assert.ok(r({ w: 64, h: 64 }, 8, 'low') >= .5 && r({ w: 8000, h: 6000 }, 24, 'high') <= 50);
});
test('take.txt has the command that makes the film', () => {
  const t = notes({ number: 3, frames: 24, fps: 12, w: 1280, h: 720, fmt: 'jpg' });
  assert.match(t, /frames: 24\nrate: {3}12 fps\nlength: 2\.00 s\nsize: {3}1280x720/); assert.match(t, /ffmpeg -framerate 12 -i frame_%04d\.jpg .* take_003\.mp4/);
});
test('colours follow the standard for HD video', () => {
  const c = (r, g, b) => { const o = toI420(new Uint8Array(Array(8).fill([r, g, b, 255]).flat()), 4, 2); assert.equal(o.length, 12); return [o[0], o[8], o[10]]; };
  assert.deepEqual(c(0, 0, 0), [16, 128, 128]); assert.deepEqual(c(255, 255, 255), [235, 128, 128]); assert.deepEqual(c(255, 0, 0), [63, 102, 240]); assert.deepEqual(c(0, 255, 0), [173, 42, 26]); assert.deepEqual(c(0, 0, 255), [32, 240, 118]);
  const o = toI420(new Uint8Array([...Array(2).fill([255, 0, 0, 255]), ...Array(2).fill([0, 0, 255, 255]), ...Array(2).fill([255, 0, 0, 255]), ...Array(2).fill([0, 0, 255, 255])].flat()), 4, 2); assert.deepEqual([...o], [63, 63, 32, 32, 63, 63, 32, 32, 102, 240, 240, 118]);
});
test('sizes read well', () => assert.deepEqual([400, 45e3, 4.56e6, 45.6e6, 2.34e9].map(bytes), ['1 KB', '45 KB', '4.6 MB', '46 MB', '2.3 GB']));
