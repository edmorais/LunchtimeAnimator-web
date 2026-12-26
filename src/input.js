// The keyboard. The list also fills the help window, so the two agree.
import { S, set } from './state.js';
import { action, say } from './actions.js';
import { keyId, isListening, assign } from './remote.js';

// [keys, what the help says, action, argument]
export const KEYS = [
  [['Space'], 'Capture a frame', 'CAPTURE'],
  [['1'], 'Shoot on ones', 'SET', { k: 'exp', v: 1 }], [['2'], 'Shoot on twos', 'SET', { k: 'exp', v: 2 }], [['3'], 'Shoot on threes', 'SET', { k: 'exp', v: 3 }],
  [['Backspace', 'Delete'], 'Delete this frame', 'DELETE'],
  [['z'], 'Undo', 'UNDO'], [['Shift+z', 'y'], 'Redo', 'REDO'],
  [['Tab'], 'Hold: compare with the last frame', 'FLIP', true],
  [['←', ','], 'Back one frame', 'STEPB'], [['→', '.'], 'Forward one frame', 'STEPF'],
  [['Home'], 'First frame', 'FIRST'], [['End'], 'Last frame', 'END'],
  [['Shift+←'], 'Move this frame earlier', 'MOVEL'], [['Shift+→'], 'Move this frame later', 'MOVER'],
  [['d'], 'Duplicate this frame', 'DUP'],
  [['p'], 'Play the whole take, or stop', 'PLAY'], [['l'], 'Play the last frames', 'PLAYLAST'], [['r'], 'Loop on or off', 'LOOP'],
  [['o'], 'Onion skin: off, 1, 3, difference', 'ONION'], [['+', '=', '↑'], 'Stronger onion skin', 'MIX', 5], [['-', '↓'], 'Weaker onion skin', 'MIX', -5],
  [['f'], 'Change the frame rate', 'FPS'], [['m'], 'Mirror', 'MIRROR'], [['g'], 'Guides', 'GUIDES'], [['t'], 'Time-lapse on or off', 'LAPSE'],
  [['c'], 'Start or choose the camera', 'CHOOSE'], [['a'], 'Adjust the camera', 'ADJUST'], [['e'], 'Export', 'EXPORT'], [['n'], 'New take', 'NEWTAKE'], [['h', '?'], 'Show these shortcuts', 'HELP', 'keys'],
];
const ARROWS = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ' ': 'Space' };
const map = new Map(KEYS.flatMap(([keys, , id, arg]) => keys.map((k) => [k, [id, arg]])));
const HELD = new Set(['STEPB', 'STEPF', 'MIX']);      // these repeat while the key is down

const nameOf = (e) => {
  const k = ARROWS[e.key] || (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  return e.shiftKey && map.has('Shift+' + k) ? 'Shift+' + k : k;
};
// a control that needs the key itself: a list, a fader, the jog, an open dialog
const busy = (e, k) => {
  const d = document.querySelector('dialog[open]');
  if (d) return d.id !== 'help' || (k !== 'h' && k !== '?');
  const t = e.target;
  if (t.matches?.('select, textarea, input:not([type=range])')) return true;
  return t.matches?.('input[type=range], [role=slider], [role=tab]') && /[←→↑↓]|Home|End/.test(k);
};

// what a key does already, in words: for the window that sets the remote's key
export const meaning = (id) => { const r = KEYS.find(([keys]) => keys.includes(ARROWS[id] || id)); return r && r[2] !== 'CAPTURE' ? r[1] : ''; };

let swallow = '';                    // the key whose release must do nothing
export function startKeyboard() {
  addEventListener('keydown', (e) => {
    if (!S.keyboard && /^\p{L}$/u.test(e.key) && !isListening() && keyId(e) !== set.remote) S.keyboard = true;      // a remote sends other keys, or its own
    if (isListening()) {             // the next key becomes the remote's; Esc and Tab still work the window
      if (['Escape', 'Tab'].includes(e.key)) return;
      e.preventDefault();
      if (!e.repeat && !['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(e.key)) { swallow = e.key; assign(keyId(e)); }
      return;
    }
    if (set.remote && keyId(e) === set.remote && !(e.ctrlKey || e.metaKey || e.altKey) && !document.querySelector('dialog[open]')) {
      e.preventDefault(); swallow = e.key;
      if (!e.repeat) action('CAPTURE');
      return;
    }
    if (e.key === 'Escape' && S.adjust && !document.querySelector('dialog[open]')) return action('ADJUST');
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !busy(e, 'z')) { e.preventDefault(); action(e.shiftKey ? 'REDO' : 'UNDO'); }
      return;
    }
    const k = nameOf(e), hit = map.get(k);
    if (!hit || busy(e, k)) return;
    if (k === 'Tab' && (e.shiftKey || S.take.empty)) return;   // nothing to compare: Tab moves the focus as usual
    e.preventDefault();
    if (e.repeat && !HELD.has(hit[0])) return;
    action(...hit);
  });
  addEventListener('keyup', (e) => {
    if (swallow === e.key) { swallow = ''; e.preventDefault(); return; }
    if (e.key === 'Tab' && S.flip) action('FLIP', false);
    if (e.key === ' ' && !busy(e, 'Space')) e.preventDefault();  // or Space would also press the focused key
  });
  addEventListener('blur', () => { if (S.flip) action('FLIP', false); });
}

// ------------------------------------------------------------------ gamepads
// On a pad the browser knows: A or a trigger captures, B is LIVE, X flips while
// held, Y plays, and the cross steps. Any other pad may be a camera remote, so
// all its buttons capture. The one set as the remote always does.
const PAD = { 0: ['CAPTURE'], 6: ['CAPTURE'], 7: ['CAPTURE'], 1: ['LIVE'], 2: ['FLIP', true], 3: ['PLAY'], 14: ['STEPB'], 15: ['STEPF'] };
const pads = new Map();              // index → which buttons were down
export function pollPads() {
  let list = [];
  try { list = navigator.getGamepads?.() || []; } catch { return; }     // not allowed here
  for (const g of list) {
    if (!g?.connected) continue;
    // a pad shows up with its first press, so that press counts
    const was = pads.get(g.index) || [], is = g.buttons.map((b) => b.pressed || b.value > .5);
    if (!pads.has(g.index)) say('GAMEPAD CONNECTED');
    pads.set(g.index, is);
    is.forEach((down, i) => {
      if (down === !!was[i]) return;
      if (!down) { if (PAD[i]?.[0] === 'FLIP' && S.flip) action('FLIP', false); return; }
      if (isListening()) return assign('pad:' + i);
      if (document.querySelector('dialog[open]')) return;
      const hit = set.remote === 'pad:' + i || g.mapping !== 'standard' ? ['CAPTURE'] : PAD[i];
      if (hit) action(...hit);
    });
  }
  for (const i of pads.keys()) if (!list[i]?.connected) pads.delete(i);
}
