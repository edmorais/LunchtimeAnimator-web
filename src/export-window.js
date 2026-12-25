// The window that shows an export: its progress, then what to do with the file.
import { S, set, setSetting } from './state.js';
import { size } from './frames.js';
import { zip, folder, video, canVideo } from './exporter.js';
import { takeName, bitrate, bytes, videoSize } from './plan.js';
import { pad } from './take.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(hover: none) and (pointer: coarse)');
let changed = () => {}, say = () => {};
export function onExport(o) { ({ changed, say } = o); }

export const canFolder = 'showDirectoryPicker' in window;
const target = () => bitrate(videoSize(size(S.take.id(0))), set.fps, set.rate, set.mbps);
const mbps = (n) => (n < 10 ? n.toFixed(1) : Math.round(n)) + ' Mbps';

// One line under the settings: what there is to export, and how large it may be.
export function outlook() {
  const t = S.take, no = S.mp4 === false ? ' This browser can’t make MP4 video.' : '';
  if (t.empty) return 'The take is empty.' + no;
  const s = size(t.id(0)), n = t.size, sec = n / set.fps, what = `${n} ${n === 1 ? 'frame' : 'frames'}, ${sec.toFixed(1)} s, ${s.w}×${s.h}.`;
  return set.fmt === 'mp4' ? `${what} Target ${mbps(target())}, so about ${bytes(target() * 1e6 * sec / 8)} or less.` : what + no;
}

let job = null, ready = null, url = '';     // ready: the finished File
function show({ title, text, done }) {
  $('exTitle').textContent = title; $('exText').textContent = text;
  $('exBar').hidden = !!done;
  const share = done && ready && !!navigator.canShare?.({ files: [ready] });
  $('exStop').textContent = done ? 'CLOSE' : 'CANCEL';
  $('exSave').hidden = !done || !ready; $('exShare').hidden = !share;
  $('exSave').classList.toggle('main', !(share && touch.matches)); $('exShare').classList.toggle('main', share && touch.matches);
}
function save() {
  URL.revokeObjectURL(url);
  url = URL.createObjectURL(ready);
  const a = document.createElement('a');
  a.href = url; a.download = ready.name; a.click();
}

const WHY = {
  RangeError: 'The images are too large for one ZIP. Choose FOLDER if there is that choice, or JPEG.',
  NoEncoder: 'This browser could not encode the video. An image sequence will work.',
  QuotaExceededError: 'There is not enough space.', NotAllowedError: 'The browser was not allowed to write there.', NoModificationAllowedError: 'That folder can’t be written to.',
  NotReadableError: 'A picture could not be read.',
};
export async function startExport() {
  const t = S.take, d = $('export');
  if (d.open || job) return;
  if (t.empty) return say('NOTHING TO EXPORT');
  const fmt = set.fmt === 'mp4' && S.mp4 === false ? 'jpg' : set.fmt, name = takeName(t.number), label = `TAKE ${pad(t.number, 3)}`;
  const what = { order: t.order, fps: set.fps, number: t.number, fmt, mbps: fmt === 'mp4' ? target() : 0 }, seconds = t.size / set.fps;
  let root = null;
  if (fmt !== 'mp4' && set.dest === 'folder' && canFolder) {
    try { root = await showDirectoryPicker({ id: 'takes', mode: 'readwrite' }); }
    catch (e) { return void (e.name === 'AbortError' || say('THE BROWSER DID NOT OPEN A FOLDER', true)); }
    if (S.take.order !== what.order) return say('THE TAKE HAS CHANGED. EXPORT AGAIN', true);
  }
  ready = null; URL.revokeObjectURL(url);
  const mine = job = { stopped: false, root, progress(i, n) { if (job !== mine) return; $('exBar').value = i / n; $('exText').textContent = `Frame ${i} of ${n}`; } };
  S.exporting = true; $('exBar').value = 0;
  show({ title: `EXPORTING ${label}`, text: 'Starting…' });
  d.showModal(); changed();
  const end = () => { job = null; S.exporting = false; };
  try {
    let text, out = null;
    if (fmt === 'mp4') {
      const v = await video(what, mine);
      out = new File([v.blob], name + '.mp4', { type: 'video/mp4' });
      text = `${out.name}, ${bytes(out.size)}, ${v.w}×${v.h}. The target was ${mbps(what.mbps)} and it took ${mbps(out.size * 8 / seconds / 1e6)}.` + (v.smaller ? ' It is smaller than the frames, because this device can’t encode video that large.' : '');
    } else if (root) text = `${what.order.length} images and take.txt are in the folder ${root.name}/${await folder(what, mine, root)}.`;
    else { out = new File([await zip(what, mine)], name + '.zip', { type: 'application/zip' }); text = `${out.name}, ${bytes(out.size)}, with ${what.order.length} images and take.txt.`; }
    if (mine.stopped) return;
    ready = out; end();
    show({ title: `${label} IS READY`, text, done: true });
    if (ready && !touch.matches) save(); else $(ready && !$('exShare').hidden ? 'exShare' : ready ? 'exSave' : 'exStop').focus();
  } catch (e) {
    if (mine.stopped) return;        // stop() has said so, and another export may be running by now
    end();
    console.warn('Export:', e, e.cause);
    show({ title: 'THE EXPORT STOPPED', text: WHY[e.name] || 'Something went wrong. ' + e.message, done: true });
  }
  changed();
}

export function startExportWindow() {
  const d = $('export'), stop = () => {
    if (job) { job.stopped = true; say('EXPORT CANCELLED' + (job.root ? '. SOME FILES ARE IN THE FOLDER' : '')); job = null; S.exporting = false; changed(); }
    if (d.open) d.close();
  };
  $('exStop').addEventListener('click', stop);
  d.addEventListener('cancel', (e) => { e.preventDefault(); stop(); });
  d.addEventListener('close', () => { if (!d.open) stop(); });       // closed some other way, such as Android's back
  $('exSave').addEventListener('click', save);
  $('exShare').addEventListener('click', async () => {
    try { await navigator.share({ files: [ready] }); }
    catch (e) { if (e.name !== 'AbortError') { $('exText').textContent = 'The browser did not share it. SAVE will work.'; $('exSave').classList.add('main'); } }
  });
  canVideo().then((yes) => { S.mp4 = yes; if (!yes && set.fmt === 'mp4') setSetting('fmt', 'jpg'); changed(); });
}
