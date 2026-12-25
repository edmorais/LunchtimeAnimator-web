// Every key, button and remote ends here, so they can't behave differently.
import { S, set, setSetting, cycle, highContrast } from './state.js';
import { add, save } from './frames.js';
import { source, grab, shapeProblem, startCamera, stopCamera, tune } from './camera.js';
import { ask } from './dialogs.js';
import { flash } from './monitor.js';
import { pad } from './take.js';

let changed = () => {};              // set by ui.js: redraw the controls
export function onChange(fn) { changed = fn; }

// Saves when the take is not what it was: every edit puts a new list in place.
let kept = null;
export function refresh() {
  if (S.ready && S.take.order !== kept) { kept = S.take.order; save(); }
  changed();
}
export function begin() {            // the saved take is in place, or there was none
  kept = S.take.order; S.ready = true; live();
  if (!S.take.empty && !S.save) say(`TAKE ${pad(S.take.number, 3)} IS BACK`);
  changed();
}

export function say(msg, bad = false, ms = 2600) {
  S.msg = msg; S.msgBad = bad; S.msgUntil = performance.now() + ms;
  changed();
}

const review = (i) => { if (S.take.empty) return; S.take.seek(i); S.mode = 'review'; };
// Going live puts the playhead back on the last frame, unless new frames go
// after this one: then it stays, and the onion skin shows what comes before.
const live = () => { S.mode = 'live'; if (set.insert === 'end') S.take.seek(S.take.size - 1); };
const edited = () => { if (S.take.empty) S.mode = 'live'; };
const flag = (k, name) => () => { setSetting(k, !set[k]); say(`${name} ${set[k] ? 'ON' : 'OFF'}`); };
const later = (what) => () => say(what + ' COMES IN A LATER STAGE');

const A = {
  CAPTURE() {
    const t = S.take, n = set.exp;
    if (S.starting || !source.width) return say('THE CAMERA IS STARTING');
    const wrong = shapeProblem();
    if (S.mode !== 'live') live();
    if (wrong) return say(wrong, true, 4000);
    t.insert(add(grab(set.mirror), set.quality === 'lossless'), n, set.insert === 'end' ? t.size : t.head + 1);
    edited(); flash();
    say(n > 1 ? `CAPTURED X${n}` : 'CAPTURED');
  },
  DELETE() {
    const t = S.take, i = t.head;
    if (!t.remove(i)) return say('NOTHING TO DELETE');
    edited(); say(`DELETED FRAME ${i + 1}`);
  },
  UNDO() { S.take.undo() ? (edited(), say('UNDONE')) : say('NOTHING TO UNDO'); },
  REDO() { S.take.redo() ? (edited(), say('REDONE')) : say('NOTHING TO REDO'); },
  DUP() { S.take.duplicate(S.take.head) ? (edited(), say('FRAME COPIED')) : say('NOTHING TO COPY'); },
  MOVEL() { if (S.take.move(S.take.head, S.take.head - 1)) { S.mode = 'review'; say(`MOVED TO ${S.take.head + 1}`); } },
  MOVER() { if (S.take.move(S.take.head, S.take.head + 1)) { S.mode = 'review'; say(`MOVED TO ${S.take.head + 1}`); } },
  STEPB() { review(S.take.head - 1); }, STEPF() { review(S.take.head + 1); },
  FIRST() { review(0); }, END() { review(S.take.size - 1); }, SEEK(i) { review(i); },
  LIVE() { live(); },
  FLIP(on) { S.flip = on; },
  SCREEN() { S.mode === 'live' ? A.CAPTURE() : live(); },   // a click on the picture
  SET({ k, v }) {
    const was = set[k];
    setSetting(k, v);
    if (k === 'size' && set.size !== was && (S.camera || S.starting)) startCamera();
    if (k === 'crop' && set.crop !== was) tune();
  },
  ONION() { setSetting('onion', cycle('onion')); say('ONION ' + (set.onion === '0' ? 'OFF' : set.onion.toUpperCase())); },
  FPS() { setSetting('fps', cycle('fps')); say(set.fps + ' FPS'); },
  MIX(d) { setSetting('mix', Math.max(0, Math.min(100, set.mix + d))); },
  MIRROR: flag('mirror', 'MIRROR'), GUIDES: flag('guides', 'GUIDES'), OSD: flag('osd', 'TEXT'),
  LOOP: flag('loop', 'LOOP'), PING: flag('ping', 'PING-PONG'), AUTOLIVE: flag('autolive', 'AUTO LIVE'),
  async NEWTAKE() {
    const t = S.take, n = t.size, name = (k) => 'TAKE ' + pad(k, 3);
    if (t.empty) return say(name(t.number) + ' IS ALREADY EMPTY');
    if (!await ask({ title: `START ${name(t.number + 1)}?`, yes: 'NEW TAKE', no: 'KEEP THIS ONE',
      text: `The ${n === 1 ? 'frame' : n + ' frames'} of take ${t.number} will be deleted when you close or reload the app. Until then, UNDO brings ${n === 1 ? 'it' : 'them'} back.` })) return;
    t.startNew(); S.mode = 'live'; say(name(t.number) + ' IS EMPTY'); refresh();
  },
  TAB(v) { setSetting(S.side ? 'sideTab' : 'tab', v); },
  CAMERA() { S.camera || S.starting ? (stopCamera(), say('CAMERA OFF')) : startCamera(); },
  SOURCE(id) { id === 'test' ? (setSetting('card', true), stopCamera()) : startCamera(id); },
  CHOOSE() {                         // the C key: the camera if there is none, else the list of them
    if (!S.camera && !S.starting) return void startCamera();
    A.TAB('camera'); changed();
    const l = document.getElementById('source');
    l.focus();
    try { l.showPicker(); } catch { /* the list has the focus; that will do */ }
  },
  // One key for on and off. Choosing what the system asks for anyway goes back
  // to following the system.
  CONTRAST() {
    const asked = matchMedia('(prefers-contrast: more)').matches, on = !highContrast();
    setSetting('contrast', on === asked ? 'auto' : on ? 'on' : 'off');
    say('HIGH CONTRAST ' + (on ? 'ON' : 'OFF'));
  },
  HELP() { const d = document.getElementById('help'); d.open ? d.close() : d.showModal(); },
  PLAY: later('PLAYBACK'), PLAYLAST: later('PLAYBACK'), LAPSE: later('TIME-LAPSE'),
  ADJUST: later('CAMERA ADJUST'), REMOTE: later('THE REMOTE KEY'), EXPORT: later('EXPORT'),
};

const EDITS = new Set(['CAPTURE', 'SCREEN', 'DELETE', 'UNDO', 'REDO', 'DUP', 'MOVEL', 'MOVER', 'NEWTAKE']);
export function action(id, arg) {
  if (!A[id]) throw new Error('No action ' + id);
  if (!S.ready && EDITS.has(id)) return say('OPENING THE TAKE…');
  A[id](arg);
  refresh();
}
