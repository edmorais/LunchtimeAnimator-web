// Every key, button and remote ends here, so they can't behave differently.
import { S, set, setSetting, cycle, highContrast } from './state.js';
import { add, save, ahead, ready, holds, unfinished } from './frames.js';
import { Player } from './player.js';
import { Countdown, Lapse } from './shutter.js';
import { awake, isAwake } from './awake.js';
import { openRemote } from './remote.js';
import * as adjust from './adjust.js';
import { startExport } from './export-window.js';
import { install, update } from './install.js';
import { source, grab, shapeProblem, startCamera, stopCamera, tune } from './camera.js';
import { ask } from './dialogs.js';
import { flash } from './monitor.js';
import { pad } from './take.js';

let changed = () => {};              // set by ui.js: redraw the controls
let moved = () => {};                // the same, but only the playhead has moved
export function onChange(all, head) { changed = all; moved = head; }

// Saves when the take is not what it was: every edit puts a new list in place.
let kept = null;
export function refresh() {
  if (S.ready && S.take.order !== kept) { kept = S.take.order; save(); }
  if (!S.camera) S.adjust = false;
  awake(S.camera || S.lapsing || timer.on || S.exporting);
  changed();
}
export function begin() {            // the saved take is in place, or there was none
  kept = S.take.order; S.ready = true; live();
  if (!S.take.empty && !S.save) say(`TAKE ${pad(S.take.number, 3)} IS BACK`);
  changed();
}

export function say(msg, bad = false, ms = 2600, big = false) {
  S.msg = msg; S.msgBad = bad; S.msgBig = big; S.msgUntil = performance.now() + ms;
  changed();
}

const review = (i) => { if (S.take.empty) return; S.take.seek(i); S.mode = 'review'; };
// Going live puts the playhead back on the last frame, unless new frames go
// after this one: then it stays, and the onion skin shows what comes before.
const live = () => {
  if (set.insert === 'end') S.take.seek(S.take.size - 1);
  else if (S.mode === 'play') S.take.seek(player.home);      // playing doesn't change where new frames go
  S.mode = 'live';
};
const edited = () => { if (S.take.empty) S.mode = 'live'; };

// ------------------------------------------------------------------ playback
let player = null;                   // with .home, where the playhead was, and .wait, until when the first pictures may load
function play(from, to) {
  const t = S.take;
  if (t.empty) return say('NOTHING TO PLAY');
  const home = S.mode === 'play' ? player.home : t.head;
  player = new Player(Math.max(0, from), to);
  player.home = home; player.wait = performance.now() + 400;
  t.seek(player.from); S.mode = 'play';
}
// over, or stopped: back to the live picture, or stay on the last frame shown
function stop() {
  if (S.mode !== 'play') return;
  if (set.autolive) live(); else S.mode = 'review';
}
export function tick(now) {
  shutter(now);
  if (S.mode !== 'play') return;
  const t = S.take, was = t.head, first = t.id(player.from);
  // as far ahead as half a second to a second, and never more than fits
  const soon = player.next(Math.min(set.fps, Math.floor(holds(first) / 2)), set.loop, set.ping, now, set.fps).map((i) => t.id(i));
  ahead(new Set(soon));
  if (player.t === null && now < player.wait && !soon.slice(0, 5).every(ready)) return;     // a moment to load, for a clean start
  const f = player.step(now, set.fps, set.loop, set.ping);
  // it ends on the last frame, even if a slow screen skipped that one
  if (f === null) { t.seek(player.from + player.n - 1); stop(); changed(); }
  else if (f !== was) { t.seek(f); moved(); }
}
// ------------------------------------------------------------------ the shutter
const timer = new Countdown(), lapse = new Lapse();
let ticked = 0, withCamera = false;  // withCamera: the time-lapse began with a camera, so it doesn't go on with the test card
const asking = () => !!document.querySelector('dialog[open]');

// `quiet`: the time-lapse, which should not speak every few seconds
function shoot(quiet = false) {
  const t = S.take, n = set.exp;
  if (S.starting || !source.width) return say('THE CAMERA IS STARTING');
  const wrong = shapeProblem();
  if (S.mode !== 'live') live();
  if (wrong) return say(wrong, true, 4000);
  t.insert(add(grab(set.mirror), set.quality === 'lossless'), n, set.insert === 'end' ? t.size : t.head + 1);
  edited(); flash();
  if (!quiet) say(n > 1 ? `CAPTURED X${n}` : 'CAPTURED');
}
// CAPTURE with the time-lapse chosen: the first frame now, the others by the clock
function startLapse() {
  if (S.starting || !source.width || shapeProblem()) return shoot();     // it says why not
  withCamera = S.camera; S.lapsing = true;
  shoot(true); lapse.begin(performance.now());
  say(`A FRAME EVERY ${set.interval.toFixed(1)} S. PRESS STOP TO END`, false, 4000, true);
  setTimeout(() => { if (S.lapsing && !isAwake()) say('KEEP THE SCREEN ON: IT MAY SLEEP', true, 7000); }, 4000);
}
const fire = () => (S.lapse ? startLapse() : shoot());
function shutter(now) {
  const away = now - ticked > 2000;  // the page was hidden, or the device slept
  ticked = now;
  if (timer.on && (away || S.mode !== 'live')) { timer.stop(); say('TIMER STOPPED'); }
  const count = timer.left(now);
  if (timer.done(now)) { S.count = 0; fire(); refresh(); }
  else if (count !== S.count) { S.count = count; changed(); }

  if (!S.lapsing) { S.lapseLeft = null; return; }
  if (S.save === 'failed') { S.lapse = S.lapsing = false; say('TIME-LAPSE STOPPED: NOT SAVED', true, 7000); return refresh(); }
  const every = set.interval * 1000;
  if (away || S.mode !== 'live' || timer.on || asking() || S.starting || (withCamera && !S.camera && !set.card) || shapeProblem()) { lapse.wait(); S.lapseLeft = null; return; }
  if (unfinished() < 4 && lapse.due(now, every)) { shoot(true); refresh(); }
  S.lapseLeft = lapse.left(now, every) / 1000;
}

// Edits while playing: the frame meant has gone by, so only stop there.
const still = (fn) => () => {
  if (S.mode !== 'play') return fn();
  S.mode = 'review'; say(`STOPPED ON FRAME ${S.take.head + 1}`);
};

const flag = (k, name) => () => { setSetting(k, !set[k]); say(`${name} ${set[k] ? 'ON' : 'OFF'}`); };

const A = {
  CAPTURE() {
    if (timer.on) { timer.stop(); S.count = 0; return say('TIMER STOPPED'); }
    if (S.lapsing) { S.lapsing = false; return say('TIME-LAPSE STOPPED. CAPTURE STARTS IT AGAIN', false, 4000, true); }
    if (!set.timer || S.starting || shapeProblem()) return fire();
    if (S.mode !== 'live') live();
    const now = performance.now();
    timer.start(now, set.timer); S.count = timer.left(now);
  },
  DELETE: still(() => {
    const t = S.take, i = t.head;
    if (!t.remove(i)) return say('NOTHING TO DELETE');
    edited(); say(`DELETED FRAME ${i + 1}`);
  }),
  UNDO() { if (S.mode === 'play') S.mode = 'review'; S.take.undo() ? (edited(), say('UNDONE')) : say('NOTHING TO UNDO'); },
  REDO() { if (S.mode === 'play') S.mode = 'review'; S.take.redo() ? (edited(), say('REDONE')) : say('NOTHING TO REDO'); },
  DUP: still(() => { S.take.duplicate(S.take.head) ? (edited(), say('FRAME COPIED')) : say('NOTHING TO COPY'); }),
  MOVE({ from, to }) { if (S.take.move(from, to)) { S.mode = 'review'; say(`MOVED TO ${S.take.head + 1}`); } },
  MOVEL: still(() => A.MOVE({ from: S.take.head, to: S.take.head - 1 })), MOVER: still(() => A.MOVE({ from: S.take.head, to: S.take.head + 1 })),
  STEPB() { review(S.take.head - 1); }, STEPF() { review(S.take.head + 1); },
  FIRST() { review(0); }, END() { review(S.take.size - 1); }, SEEK(i) { review(i); },
  LIVE() { live(); },
  FLIP(on) { S.flip = on; },
  SCREEN() { S.mode === 'live' ? A.CAPTURE() : S.mode === 'play' ? stop() : live(); },   // a click on the picture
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
    stop();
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
  PLAY() { S.mode === 'play' ? stop() : play(0, S.take.size - 1); },
  PLAYLAST() { play(S.take.size - set.last, S.take.size - 1); },
  LAPSE() {
    S.lapse = !S.lapse; S.lapsing = false;
    if (!S.lapse) return say('TIME-LAPSE OFF');
    if (S.mode !== 'live') live();
    say('PRESS CAPTURE TO START TIME-LAPSE', false, 6000);      // a phone's display cuts the end off
  },
  ADJUST() {
    if (S.adjust) { S.adjust = false; return; }
    if (!S.camera) return say('START THE CAMERA FIRST');
    A.TAB('camera'); S.adjust = true;
  },
  ADJ({ id, v }) { adjust.move(id, v); }, ADJAUTO(id) { adjust.toggle(id); },
  REVERT() { adjust.revert(); say('CAMERA AS IT WAS'); },
  REMOTE() { openRemote(); },
  EXPORT() { stop(); startExport(); },
  INSTALL() { install(); }, UPDATE() { update(); },
};

const EDITS = new Set(['CAPTURE', 'SCREEN', 'DELETE', 'UNDO', 'REDO', 'DUP', 'MOVE', 'MOVEL', 'MOVER', 'NEWTAKE']);
export function action(id, arg) {
  if (!A[id]) throw new Error('No action ' + id);
  if (!S.ready && EDITS.has(id)) return say('OPENING THE TAKE…');
  A[id](arg);
  refresh();
}
