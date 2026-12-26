// The help window: what this is, and the keyboard shortcuts where there is a keyboard.
//
// A browser doesn't tell whether a keyboard is connected. A computer has one; on
// a phone or tablet, the first letter typed gives it away (input.js).
import { S } from './state.js';

const $ = (id) => document.getElementById(id), TABS = ['about', 'keys'];
const handheld = matchMedia('(hover: none) and (pointer: coarse)');
let tab = 'about';

export function drawHelp() {
  const keyboard = S.keyboard || !handheld.matches, now = keyboard ? tab : 'about';
  $('helpTabs').hidden = !keyboard; $('help-keys').hidden = !keyboard;
  for (const t of TABS) {
    const b = $('ht-' + t), on = t === now;
    b.setAttribute('aria-selected', on); b.classList.toggle('latched', on); b.tabIndex = on ? 0 : -1;
    $('help-' + t).classList.toggle('off', !on);      // it keeps its place, so the window doesn't change size
  }
}
const show = (t) => { tab = t; drawHelp(); $('help').scrollTop = 0; };

// opens on that page, or closes
export function help(t) {
  const d = $('help');
  if (d.open) return d.close();
  show(t); d.showModal();
  if (!$('helpTabs').hidden) $('ht-' + t).focus();      // not the first one, whichever is open
}
export function startHelp(keys) {
  $('helpKeys').replaceChildren(...keys);
  TABS.forEach((t, i) => {
    $('ht-' + t).addEventListener('click', () => show(t));
    $('ht-' + t).addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const o = TABS[1 - i]; show(o); $('ht-' + o).focus(); } });
  });
  handheld.addEventListener('change', drawHelp);
  drawHelp();
}
