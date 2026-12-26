// The controls: connects the page to the actions, keeps it in step with the
// state, and chooses the layout.
import { S, set, THEMES, theme } from './state.js';
import { action, onChange } from './actions.js';
import { aspect, fit } from './monitor.js';
import { thumb, size } from './frames.js';
import { pad, timecode } from './take.js';
import { KEYS } from './input.js';
import { keyName } from './remote.js';
import { rows } from './adjust.js';
import { startHelp, drawHelp } from './help.js';
import { canInstall } from './install.js';
import { outlook, canFolder } from './export-window.js';

const $ = (id) => document.getElementById(id);
const all = (q) => [...document.querySelectorAll(q)];
const device = $('device');

// ================================================================== the page's controls
//   data-act="X"      a key that does action X          (data-repeat: again while held)
//   data-hold="X"     X is on while the key is held
//   data-key="k"      a setting: a group of keys with data-v, or a fader
//   data-toggle="k"   a setting that is on or off
//   data-when="k=v"   shown only with that setting
const TOGGLES = { loop: 'LOOP', ping: 'PING', autolive: 'AUTOLIVE', mirror: 'MIRROR', guides: 'GUIDES', osd: 'OSD', lapse: 'LAPSE' };

function bind() {
  for (const b of all('[data-act]')) {
    if ('repeat' in b.dataset) holdToRepeat(b, () => action(b.dataset.act));
    else b.addEventListener('click', () => action(b.dataset.act));
  }
  for (const b of all('[data-hold]')) {
    const go = (on) => () => { if (S.flip !== on) action(b.dataset.hold, on); b.classList.toggle('pressed', on); };
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); go(true)(); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(t, go(false));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(true)(); } });
    b.addEventListener('keyup', (e) => { if (e.key === 'Enter') go(false)(); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());     // a long press on a phone
  }
  for (const b of all('[data-toggle]')) b.addEventListener('click', () => action(TOGGLES[b.dataset.toggle]));
  for (const g of all('.seg')) g.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b) action('SET', { k: g.dataset.key, v: b.dataset.v });
  });
  for (const f of all('input[data-key]')) f.addEventListener('input', () => action('SET', { k: f.dataset.key, v: f.value }));

  $('source').addEventListener('change', (e) => action('SOURCE', e.target.value));

  const tabs = all('.tab');
  tabs.forEach((t) => {
    t.addEventListener('click', () => { action('TAB', t.dataset.tab); $('panels').scrollTop = 0; });
    t.addEventListener('keydown', (e) => {
      const row = tabs.filter((x) => x.offsetWidth), i = row.indexOf(t), [back, on] = S.side ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
      const to = { [back]: i - 1, [on]: i + 1, Home: 0, End: row.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const n = row[(to + row.length) % row.length];
      n.focus(); n.click();
    });
  });

  const screen = $('screen');
  screen.addEventListener('click', () => action('SCREEN'));
  let turned = 0;
  $('monitor').addEventListener('wheel', (e) => {       // the wheel steps through frames
    e.preventDefault();
    turned += e.deltaY;
    while (Math.abs(turned) >= 50) { action(turned > 0 ? 'STEPF' : 'STEPB'); turned -= Math.sign(turned) * 50; }
  }, { passive: false });
}

function holdToRepeat(b, fn) {
  let t = 0;
  const stop = () => clearTimeout(t);
  b.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    fn();
    t = setTimeout(function again() { fn(); t = setTimeout(again, 90); }, 400);
  });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) b.addEventListener(n, stop);
  b.addEventListener('click', (e) => { if (e.detail === 0) fn(); });    // the keyboard, or a screen reader
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ================================================================== faders under a finger
// A native slider jumps to the finger as soon as it is touched, so scrolling the
// panel changed settings. On a touch screen the slider itself takes no touches
// (app.css) and its row does this instead: a drag sideways moves the fader by as
// much as the finger, from anywhere on the row; up, down or a tap does nothing.
function bindFaders() {
  const panels = $('panels');
  let g = null;                      // { id, x, y, row, input, from, on }
  const put = (v) => { g.input.value = v; g.input.dispatchEvent(new Event('input', { bubbles: true })); };
  const end = () => { g?.row.classList.remove('held'); g = null; };
  panels.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.fader'), input = row?.querySelector('input');
    if (g || !input || e.target === input) return;      // with a mouse the slider works by itself
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, row, input, from: Number(input.value), on: false };
  });
  panels.addEventListener('pointermove', (e) => {
    if (e.pointerId !== g?.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dx) < 1.5 * Math.abs(dy)) return end();      // scrolling
      g.on = true; g.x = e.clientX;  // from here, so it doesn't jump
      g.row.setPointerCapture(e.pointerId); g.row.classList.add('held');
      return;
    }
    put(g.from + dx / (g.input.offsetWidth - 20) * (g.input.max - g.input.min));
  });
  panels.addEventListener('pointerup', (e) => { if (e.pointerId === g?.id) end(); });
  panels.addEventListener('pointercancel', (e) => { if (e.pointerId !== g?.id) return; if (g.on) put(g.from); end(); });    // it was a scroll after all
}

// ================================================================== the jog
function bindJog() {
  const jog = $('jog'), STEP = 12;
  let from = null, x = 0;
  jog.addEventListener('pointerdown', (e) => { jog.setPointerCapture(e.pointerId); from = { x: e.clientX, head: S.take.head, at: x }; });
  jog.addEventListener('pointermove', (e) => {
    if (!from) return;
    const d = e.clientX - from.x, to = Math.max(0, Math.min(S.take.size - 1, from.head + Math.round(d / STEP)));
    x = from.at + d;
    $('jogIn').style.setProperty('--jx', x + 'px');
    if (!S.take.empty && to !== S.take.head) action('SEEK', to);
  });
  for (const n of ['pointerup', 'pointercancel']) jog.addEventListener(n, () => { from = null; });
  jog.addEventListener('keydown', (e) => {
    const id = { ArrowLeft: 'STEPB', ArrowDown: 'STEPB', ArrowRight: 'STEPF', ArrowUp: 'STEPF', Home: 'FIRST', End: 'END' }[e.key];
    if (id) { e.preventDefault(); action(id); }
  });
}

// ================================================================== the filmstrip
// Only the frames in view are in the page, so a take can be thousands long.
const strip = $('strip'), stripIn = $('stripIn'), made = new Map();
let stripHead = -1;
function cellWidth() {
  const t = S.take, s = !t.empty && size(t.id(0));
  return Math.round(stripIn.clientHeight * (s ? s.w / s.h : 16 / 9)) + 4;
}
export function drawStrip() {
  const t = S.take, w = cellWidth();
  $('stripEmpty').hidden = !t.empty;
  stripIn.style.width = Math.max(0, t.size * w - 4) + 'px';
  if (t.head !== stripHead) {                            // keep the current frame in view
    stripHead = t.head;
    const l = t.head * w, view = strip.clientWidth - 12;
    if (l < strip.scrollLeft) strip.scrollLeft = l;
    else if (l + w > strip.scrollLeft + view) strip.scrollLeft = l + w - view;
  }
  const a = Math.max(0, Math.floor(strip.scrollLeft / w) - 2), b = Math.min(t.size, Math.ceil((strip.scrollLeft + strip.clientWidth) / w) + 2);
  for (const [i, el] of made) if (i < a || i >= b) { el.remove(); made.delete(i); }
  for (let i = a; i < b; i++) {
    let el = made.get(i);
    if (!el) {
      el = document.createElement('button');
      el.className = 'fr'; el.tabIndex = -1;
      el.append(document.createElement('canvas'), document.createElement('b'));
      el.lastChild.textContent = i + 1;
      el.addEventListener('click', () => { if (!dragged) action('SEEK', i); });
      made.set(i, el); stripIn.append(el);
    }
    el.style.left = i * w + 'px'; el.style.width = w - 4 + 'px';
    el.classList.toggle('on', i === t.head);
    el.classList.toggle('held', i > 0 && t.id(i) === t.id(i - 1));
    el.setAttribute('aria-label', 'Frame ' + (i + 1));
    if (i === t.head) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    if (el.dataset.id !== String(t.id(i))) {
      const src = thumb(t.id(i)), c = el.firstChild;
      if (src) { c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); el.dataset.id = t.id(i); }
    }
  }
}

// Drag a frame to another place: at once with a mouse, after a short press with
// a finger, because a finger that just moves scrolls the strip. The MOVE keys and
// Shift+arrows do the same without dragging.
let dragged = false;                 // the click that ends a drag is not a click
function bindDrag() {
  let d = null, timer = 0;           // { from, x, y, id, touch, ghost, mark, raf }
  const slot = () => Math.max(0, Math.min(S.take.size, Math.round((d.x - stripIn.getBoundingClientRect().left) / cellWidth())));
  function lift() {
    const el = made.get(d.from);
    if (!el || S.take.order !== d.order) return drop(false);
    if (S.mode === 'play') action('SEEK', S.take.head);
    d.ghost = document.createElement('canvas'); d.ghost.className = 'ghost';
    const c = el.firstChild; d.ghost.width = c.width; d.ghost.height = c.height; d.ghost.getContext('2d').drawImage(c, 0, 0);
    d.ghost.style.width = el.offsetWidth + 'px'; d.ghost.style.height = el.offsetHeight + 'px';
    d.mark = document.createElement('i'); d.mark.className = 'mark';
    document.body.append(d.ghost); stripIn.append(d.mark);
    el.classList.add('lifted'); strip.classList.add('dragging');
    if (d.touch) navigator.vibrate?.(12);
    dragged = true;
    follow();
  }
  function follow() {                // keeps going while the pointer rests at an end of the strip, to scroll it
    const r = strip.getBoundingClientRect(), edge = 36, by = d.x < r.left + edge ? d.x - r.left - edge : d.x > r.right - edge ? d.x - r.right + edge : 0;
    // by the clock, not by redraws, or it would crawl on a slow screen: up to 1400 pixels a second
    const now = performance.now(), dt = Math.min(.25, (now - (d.last ?? now)) / 1000);
    d.last = now;
    if (by) strip.scrollLeft += Math.round(Math.max(-1, Math.min(1, by / edge)) * 1400 * dt);
    d.mark.style.left = slot() * cellWidth() - 4 + 'px';
    d.ghost.style.transform = `translate(${d.x - d.ghost.offsetWidth / 2}px, ${d.y - d.ghost.offsetHeight * (d.touch ? 1.25 : 1.05)}px)`;
    made.get(d.from)?.classList.add('lifted');
    d.raf = requestAnimationFrame(follow);
  }
  function drop(yes) {
    if (!d) return;
    clearTimeout(timer); cancelAnimationFrame(d.raf);
    const { ghost, mark, from, order } = d, to = ghost ? slot() : 0;     // where the pointer is now, not at the last redraw
    d = null;
    if (!ghost) return;
    ghost.remove(); mark.remove(); strip.classList.remove('dragging');
    for (const el of made.values()) el.classList.remove('lifted');
    setTimeout(() => { dragged = false; });      // after the click that follows
    if (yes && S.take.order === order) action('MOVE', { from, to: to > from ? to - 1 : to });
  }
  strip.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.fr');
    if (!el || e.button || d) return;
    const from = [...made].find(([, x]) => x === el)[0];
    d = { from, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch', order: S.take.order };
    if (d.touch) timer = setTimeout(lift, 380);
  });
  addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    d.x = e.clientX; d.y = e.clientY;
    if (d.ghost || Math.hypot(d.x - d.x0, d.y - d.y0) < 7) return;
    if (d.touch) drop(false); else lift();       // the finger is scrolling; the mouse is dragging
  });
  addEventListener('pointerup', (e) => { if (d && e.pointerId === d.id) drop(true); });
  addEventListener('pointercancel', (e) => { if (d && e.pointerId === d.id) drop(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && d?.ghost) { e.preventDefault(); drop(false); } });
  strip.addEventListener('touchmove', (e) => { if (d?.ghost) e.preventDefault(); }, { passive: false });    // or the strip would scroll too
  strip.addEventListener('contextmenu', (e) => e.preventDefault());     // a long press on a phone
}

// ================================================================== keep the page in step
const BAR = { dark: '#171a20', light: '#e9ecf1', darkhc: '#000000', lighthc: '#ffffff' };      // the system's own bar above the app
function applyTheme() {
  const t = theme(), d = document.documentElement.dataset;
  if (t.endsWith('hc')) d.contrast = 'more'; else delete d.contrast;
  if (t.startsWith('light')) d.shade = 'light'; else delete d.shade;
  document.querySelector('meta[name="theme-color"]').content = BAR[t];
  $('btTheme').setAttribute('aria-label', `UI look: ${THEMES[t].toLowerCase()}. Change`);
}

// The list of cameras. Until the browser tells their names, one line stands for all.
let listed = '';
function drawCameras() {
  const on = S.camera || S.starting, rows = [['test', 'TEST CARD'], ...(S.cams.length ? S.cams.map((c) => [c.id, c.name]) : [['any', 'CAMERA']])];
  const now = S.camera ? S.camId : on ? set.cam : 'test';
  if (on && !rows.some(([id]) => id === now)) rows.push([now, S.starting ? 'STARTING…' : S.source]);
  const key = JSON.stringify(rows);
  if (key !== listed) { listed = key; $('source').replaceChildren(...rows.map(([id, name]) => new Option(name, id))); }
  $('source').value = now;
  $('btCam').textContent = on ? 'STOP' : 'START';
  $('btCall').hidden = S.camera || set.card || S.mode !== 'live' || !S.ready || S.count > 0;
  $('callText').textContent = S.starting ? 'STARTING…' : 'START CAMERA';
  $('btCall').disabled = S.starting;
}

// The camera's adjustments take the place of the other camera settings. The rows
// depend on the camera, so they are made here and then only updated.
let adjWas = '', adjOpen = false;
function drawAdjust() {
  device.classList.toggle('adjusting', S.adjust);
  if (S.adjust !== adjOpen) {
    adjOpen = S.adjust; adjWas = '';
    if (adjOpen) { $('panels').scrollTop = 0; for (const ms of [400, 1500]) setTimeout(() => { if (S.adjust) drawAdjust(); }, ms); }    // Chrome tells late what a camera can do
    else if (document.activeElement === document.body || $('p-adjust').contains(document.activeElement)) setTimeout(() => $('btAdjust').focus({ preventScroll: true }));
  }
  if (!S.adjust || (S.starting && adjWas)) return;      // it starts again for AUTO: the rows stay
  const { rows: list, missing, changed } = rows(), key = list.map((r) => r.id + r.key).join();
  if (key !== adjWas || !$('adjs').children.length) {
    adjWas = key;
    $('adjs').replaceChildren(...list.map((r) => {
      const d = document.createElement('div'); d.className = 'adj'; d.dataset.id = r.id;
      if (!r.onoff) {
        d.innerHTML = '<label class="fader"><span class="lab"></span><output></output><input type="range" min="0" max="1000"></label>';
        d.querySelector('.lab').textContent = r.name;
        d.querySelector('input').addEventListener('input', (e) => action('ADJ', { id: r.id, v: e.target.value }));
      }
      if (r.key || r.onoff) {
        const b = document.createElement('button'), led = document.createElement('i');
        b.className = 'key'; led.className = 'led'; b.append(led, r.onoff ? r.name : 'AUTO');
        if (r.key) b.setAttribute('aria-label', `Automatic ${r.name.toLowerCase()}`);
        b.addEventListener('click', () => action('ADJAUTO', r.id));
        d.append(b);
      }
      return d;
    }));
    if (document.activeElement === document.body) $('adjs').querySelector('input, button')?.focus({ preventScroll: true });
  }
  list.forEach((r, i) => {
    const d = $('adjs').children[i], f = d.querySelector('input'), b = d.querySelector('.key'), on = r.onoff ? r.on : r.auto;
    if (f) { f.step = r.step; if (document.activeElement !== f || r.auto) f.value = r.at; f.style.setProperty('--p', f.value / 1000); f.setAttribute('aria-valuetext', r.text); f.previousElementSibling.textContent = r.text; }
    if (b) { b.classList.toggle('latched', on); b.setAttribute('aria-pressed', on); }
  });
  const none = $('adjNone');
  none.hidden = !missing.length;
  none.textContent = list.length ? `This camera or browser does not offer: ${missing.join(', ').toLowerCase()}.` : 'This camera, or this browser, does not let a page change its settings. On a computer or an Android phone, Chrome and Edge offer the most.';
  $('btRevert').disabled = !changed;
}

function drawTabs() {
  const tab = S.side ? set.sideTab : set.tab;
  device.dataset.tab = tab;
  $('tabs').setAttribute('aria-orientation', S.side ? 'vertical' : 'horizontal');
  for (const b of all('.tab')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }
  for (const p of all('.panel')) p.classList.toggle('on', p.dataset.tab === tab);
}

let msgT = 0, shape = 0;
export function sync() {
  const t = S.take;
  device.dataset.mode = S.mode;
  applyTheme();
  for (const g of all('.seg')) for (const b of g.children) {
    const on = b.dataset.v === String(set[g.dataset.key]);
    b.classList.toggle('latched', on); b.setAttribute('aria-pressed', on);
  }
  for (const b of all('[data-toggle]')) {
    const k = b.dataset.toggle, on = k === 'lapse' ? S.lapse : set[k];
    b.classList.toggle('latched', on); b.setAttribute('aria-pressed', on);
  }
  for (const f of all('input[data-key]')) {
    const v = set[f.dataset.key], text = v.toFixed(f.dataset.dec || 0) + f.dataset.unit;
    f.value = v;
    f.style.setProperty('--p', (v - f.min) / (f.max - f.min));
    f.setAttribute('aria-valuetext', text);
    f.previousElementSibling.textContent = text;
  }
  for (const e of all('[data-when]')) e.hidden = !e.dataset.when.split('&').every((c) => { const [k, v] = c.split('='); return v.split('|').includes(String(set[k])); });
  if (!canFolder) $('fDest').hidden = true;
  $('btMp4').hidden = S.mp4 === false;
  // one place in the corner for both, and a new version comes first
  $('btUpdate').hidden = !S.update; $('btInstall').hidden = S.update || !canInstall();
  device.classList.toggle('offers', S.update || canInstall());
  $('exInfo').textContent = outlook();
  drawTabs(); drawHelp();

  // the display
  $('rdMode').textContent = S.mode.toUpperCase();
  $('rdTake').textContent = 'TAKE ' + pad(t.number, 3);
  const ann = { cam: S.camera, loop: set.loop || set.ping, lapse: S.lapse, save: S.save };
  for (const e of all('[data-ann]')) e.classList.toggle('on', ann[e.dataset.ann]);
  const lamp = document.querySelector('[data-ann=save]'), unsaved = S.save === 'failed' || S.save === 'off';
  lamp.classList.toggle('bad', unsaved); lamp.textContent = unsaved ? 'NOT SAVED' : 'SAVE';
  drawCameras();
  drawAdjust();
  $('btRemote').textContent = set.remote ? 'REMOTE: ' + keyName(set.remote) : 'SET REMOTE KEY';
  $('count').hidden = !S.count; $('count').textContent = S.count || '';
  $('capLabel').textContent = S.count ? 'CANCEL' : S.lapsing ? 'STOP' : 'CAPTURE'; $('capIcon').setAttribute('href', S.count || S.lapsing ? '#i-stop' : '#i-rec');
  const left = S.msgUntil - performance.now(), msg = $('rdMsg'), text = left > 0 ? S.msg : '';
  if (msg.textContent !== text) msg.textContent = text;
  msg.classList.toggle('bad', S.msgBad);
  S.msgCut = !!text && msg.scrollWidth > msg.clientWidth;      // then monitor.js writes it over the picture's corner
  clearTimeout(msgT);
  if (left > 0) msgT = setTimeout(sync, left + 20);

  const playing = S.mode === 'play';
  $('playIcon').setAttribute('href', playing ? '#i-stop' : '#i-play');
  $('playLabel').textContent = playing ? 'STOP' : 'PLAY';
  $('screen').setAttribute('aria-label', S.mode === 'live' ? `Live picture. Click to ${S.lapsing ? 'stop the time-lapse' : S.lapse ? 'start the time-lapse' : 'capture a frame'}.` : playing ? 'Playing. Click to stop.' : `Frame ${t.head + 1} of ${t.size}. Click to go back to the live picture.`);
  if (aspect() !== shape) { shape = aspect(); layout(); }
  drawHead();
}
// what follows the playhead; during playback nothing else needs redrawing
function drawHead() {
  const t = S.take, jog = $('jog');
  $('rdFrame').textContent = pad(t.head + 1, 3);
  $('rdTotal').textContent = '/' + t.size;
  $('rdTime').textContent = timecode(Math.max(0, t.head), set.fps);
  jog.setAttribute('aria-valuemax', t.size); jog.setAttribute('aria-valuenow', t.head + 1);
  drawStrip();
}

// ================================================================== layout
export function layout() {
  const W = document.documentElement.clientWidth, H = innerHeight;
  // side: a phone held sideways, too low for keys and panels at once
  const mode = W / H >= 1.05 && W >= 560 && H < 500 ? 'side' : W >= 1180 && H >= 800 && W / H >= 1.2 ? 'desk' : W / H >= 1.05 && W >= 560 ? 'land' : 'port';
  device.dataset.layout = mode; S.side = mode === 'side';
  drawTabs();
  const a = aspect(), inner = device.clientWidth - 2 * parseFloat(getComputedStyle(device).paddingLeft);
  if (mode === 'port') {
    // the picture's full width if it is wide; an upright one gets what the keys and a
    // little of the panel leave, and never more than half the height
    const css = getComputedStyle(device), rows = ['.display', '.film', '.transport', '.tabs'].reduce((n, q) => n + device.querySelector(q).offsetHeight, 0);
    const room = device.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - 5 * parseFloat(css.rowGap) - rows - 110;
    device.style.setProperty('--mh', Math.round(Math.min(inner / a, Math.max(200, Math.min(room, H * .5)))) + 'px');
  } else if (mode === 'side') {
    const css = getComputedStyle(device), high = (q) => device.querySelector(q).offsetHeight, gap = parseFloat(css.rowGap), rail = $('tabs').offsetWidth + 2 * gap;
    const room = device.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - high('.display') - high('.film') - 2 * gap;
    device.style.setProperty('--lw', Math.round(Math.max(inner - rail - 380, Math.min(room * a, inner - rail - 266))) + 'px');
  } else if (mode === 'land') {
    const room = device.clientHeight - 40 - $('monitor').parentElement.querySelector('.film').offsetHeight;
    device.style.setProperty('--lw', Math.round(Math.max(inner * .42, Math.min(room * a, inner * (W < 900 ? .56 : .63), inner - 330))) + 'px');
  } else {
    device.style.setProperty('--rw', Math.round(Math.max(560, Math.min(760, inner * .42))) + 'px');
  }
  fit();
  drawStrip();
}

export function startUI() {
  bind(); bindFaders(); bindJog(); bindDrag();
  const names = { ' ': 'Space' };
  startHelp(KEYS.map(([keys, text]) => {
    const row = document.createElement('div'), k = document.createElement('dt'), v = document.createElement('dd');
    k.textContent = keys.slice(0, 2).map((s) => names[s] || s.replace(/\b[a-z]$/, (c) => c.toUpperCase())).join('  ');
    v.textContent = text;
    row.append(k, v);
    return row;
  }));
  onChange(sync, drawHead);
  strip.addEventListener('scroll', drawStrip, { passive: true });
  strip.addEventListener('wheel', (e) => { if (!e.deltaX) { e.preventDefault(); strip.scrollLeft += e.deltaY; } }, { passive: false });
  for (const q of ['contrast: more', 'color-scheme: light']) matchMedia(`(prefers-${q})`).addEventListener('change', sync);
  addEventListener('resize', layout);
  document.fonts?.ready.then(layout);
  sync();
  layout();
}
