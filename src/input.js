// The keyboard. The list also fills the help window, so the two agree.
import { S } from './state.js';
import { action } from './actions.js';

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
  [['c'], 'Start or choose the camera', 'CHOOSE'], [['a'], 'Adjust the camera', 'ADJUST'], [['e'], 'Export', 'EXPORT'], [['n'], 'New take', 'NEWTAKE'], [['h', '?'], 'Help', 'HELP'],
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

export function startKeyboard() {
  addEventListener('keydown', (e) => {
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
    if (e.key === 'Tab' && S.flip) action('FLIP', false);
    if (e.key === ' ' && !busy(e, 'Space')) e.preventDefault();  // or Space would also press the focused key
  });
  addEventListener('blur', () => { if (S.flip) action('FLIP', false); });
}
