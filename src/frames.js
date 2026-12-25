// The pictures behind the take's ids. Stage 1 keeps them in memory; stage 2
// puts IndexedDB underneath, with the same three functions on top.
const TH = 156;                      // thumbnail height, twice the tallest one drawn
const images = new Map();
let next = 1;

export function add(canvas) {
  const full = copy(canvas, canvas.width, canvas.height);
  const thumb = copy(canvas, Math.max(2, Math.round(canvas.width * TH / canvas.height)), TH);
  const id = next++;
  images.set(id, { full, thumb });
  return id;
}
export const picture = (id) => images.get(id)?.full;
export const thumb = (id) => images.get(id)?.thumb;
export function keepOnly(ids) { for (const id of images.keys()) if (!ids.has(id)) images.delete(id); }

function copy(src, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, w, h);
  return c;
}
