// A picture as video stores it: brightness for each pixel, colour for each
// block of four (I420), in BT.709 with limited range, which every player and
// editing program expects.
//
// The browser can do this, but not always well: Firefox converts by an older
// standard than the one it writes in the file, so the film's colours are off.
//
// Pure: runs in Node too (test/export.test.js). Width and height must be even.
export const SPACE = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
export function toI420(p, w, h) {
  const o = new Uint8Array(w * h * 1.5);
  let u = w * h, v = u * 1.25;
  for (let i = 0, k = 0; i < w * h; i++, k += 4) o[i] = 16.5 + .182586 * p[k] + .614231 * p[k + 1] + .062007 * p[k + 2];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const a = 4 * (y * w + x), b = a + 4 * w;
    const r = p[a] + p[a + 4] + p[b] + p[b + 4], g = p[a + 1] + p[a + 5] + p[b + 1] + p[b + 5], l = p[a + 2] + p[a + 6] + p[b + 2] + p[b + 6];
    o[u++] = 128.5 + (-.100644 * r - .338572 * g + .439216 * l) / 4;
    o[v++] = 128.5 + (.439216 * r - .398942 * g - .040274 * l) / 4;
  }
  return o;
}
