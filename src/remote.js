// The key a remote sends. Most remotes act as a keyboard, but each sends its own
// key, so the user presses it once and it is kept.
import { set, setSetting } from './state.js';

const $ = (id) => document.getElementById(id);
const REFUSED = new Set(['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Dead', 'Process']);

// What to remember a key by. Some remotes send keys without a name.
export function keyId(e) {
  const k = e.key && e.key !== 'Unidentified' ? e.key : e.code || '';
  return k.length === 1 ? k.toLowerCase() : k;
}
export function keyName(id) {
  if (!id) return 'NONE';
  if (id === ' ') return 'SPACE';
  if (id.startsWith('pad:')) return 'GAMEPAD ' + (Number(id.slice(4)) + 1);
  return id.replace(/^Arrow/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').toUpperCase();
}

let listening = false, changed = () => {}, shoot = () => {}, others = () => '';
export const isListening = () => listening;
// `others`: what a key does already, in words
export function onRemote(o) { ({ changed, shoot, others } = o); }

function draw(msg) {
  $('remoteNow').textContent = keyName(set.remote);
  $('remoteMsg').textContent = msg;
  $('remoteClear').disabled = !set.remote;
}
export function openRemote() {
  const d = $('remote');
  if (d.open) return;
  listening = true;
  draw('Press the button on your remote now, or any key or gamepad button.');
  d.showModal();
}
export function assign(id) {
  if (!id) return draw('That button has no name the browser can tell. Try another one.');
  if (REFUSED.has(id)) return draw(`${keyName(id)} is needed for other things. Try another one.`);
  listening = false;
  setSetting('remote', id);
  const was = others(id);
  draw(`${keyName(id)} now captures a frame.` + (was ? ` It no longer does this: ${was.toLowerCase()}.` : ''));
  $('remoteClose').focus();
  changed();
}

// ------------------------------------------------------------------ a headset's button
// It reaches a page only while the page plays sound, so silence is played. Only
// until the app closes, because it takes the sound away from a music app.
let sound = null;
function silence() {                 // ten seconds of it, as a WAV
  const n = 80000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), s = (at, t) => [...t].forEach((c, i) => { b[at + i] = c.charCodeAt(0); });
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
const BUTTONS = ['play', 'pause', 'nexttrack', 'previoustrack'];
async function headset(on) {
  const ms = navigator.mediaSession, key = $('headset');
  if (on) {
    sound ||= Object.assign(new Audio(silence()), { loop: true });
    try { await sound.play(); } catch { return draw('The browser did not allow it.'); }
    try { ms.metadata = new MediaMetadata({ title: 'Lunchtime Animator' }); } catch { /* only a name on the lock screen */ }
  } else sound?.pause();
  try { ms.playbackState = on ? 'playing' : 'none'; } catch { /* the buttons may still work */ }
  for (const b of BUTTONS) try { ms.setActionHandler(b, on ? () => { sound.play().catch(() => {}); if (!$('remote').open) shoot(); else draw('The headset button works.'); } : null); } catch { /* it doesn't know this one */ }
  key.setAttribute('aria-pressed', on); key.classList.toggle('latched', on);
  if (on) draw('Now press the button on the headset. If nothing changes here, it can’t be used.');
}

export function startRemote() {
  $('remote').addEventListener('close', () => { listening = false; });
  $('remoteClear').addEventListener('click', () => { setSetting('remote', ''); listening = true; draw('Cleared. Press another button, or close this window.'); changed(); });
  $('headset').hidden = !('mediaSession' in navigator);
  $('headset').addEventListener('click', () => { listening = false; headset($('headset').getAttribute('aria-pressed') !== 'true'); });
}
