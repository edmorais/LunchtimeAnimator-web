// Where the picture comes from. Stage 1 has the built-in test card only.
//
// A source has `picture` (anything drawImage takes), `width` and `height`.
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

export let source = new TestCard();

// The live picture as a canvas of its own, mirrored if the monitor is:
// what you see is what you get.
export function grab(mirror) {
  const c = document.createElement('canvas');
  c.width = source.width; c.height = source.height;
  const x = c.getContext('2d', { alpha: false });
  if (mirror) { x.translate(c.width, 0); x.scale(-1, 1); }
  x.drawImage(source.picture, 0, 0, c.width, c.height);
  return c;
}
