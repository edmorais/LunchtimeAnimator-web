// What an export will be: names, bitrate, and the notes that go with the images.
//
// Pure: no browser calls, so it runs in Node (test/export.test.js).
import { pad } from './take.js';

export const takeName = (number) => 'take_' + pad(number, 3);
export const frameName = (i, fmt) => `frame_${pad(i + 1, 4)}.${fmt}`;

// Mbps to ask for. In stop motion little stays the same from frame to frame, so
// a slow frame rate saves less than it seems: hence the square root.
const PER = { low: .15, med: .35, high: .8 };          // bits for each pixel at 12 fps
export function bitrate({ w, h }, fps, rate, mbps) {
  if (rate === 'custom') return mbps;
  return Math.max(.5, Math.min(50, Number((w * h * Math.sqrt(12 * fps) * PER[rate] / 1e6).toPrecision(2))));
}
export function bytes(n) {
  return n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB' : (n / 1e9).toFixed(1) + ' GB';
}
// video needs even sizes; `long`: the longest side allowed
export function videoSize({ w, h }, long = Infinity) {
  const k = Math.min(1, long / Math.max(w, h)), even = (n) => Math.max(2, 2 * Math.floor(n * k / 2 + .001));
  return { w: even(w), h: even(h) };
}
export function notes({ number, frames, fps, w, h, fmt }) {
  const name = takeName(number);
  return [`Lunchtime Animator take ${pad(number, 3)}`, `frames: ${frames}`, `rate:   ${fps} fps`, `length: ${(frames / fps).toFixed(2)} s`, `size:   ${w}x${h}`, '',
    'assemble with:', `ffmpeg -framerate ${fps} -i frame_%04d.${fmt} -c:v libx264 -pix_fmt yuv420p ${name}.mp4`, ''].join('\n');
}
