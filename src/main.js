import { S, set, setSetting } from './state.js';
import { action } from './actions.js';
import { draw } from './monitor.js';
import { startKeyboard } from './input.js';
import { startUI, layout } from './ui.js';

startUI();
startKeyboard();
(function frame(now) { draw(now); requestAnimationFrame(frame); })(performance.now());

window.__lunchtime = { S, set, setSetting, action, layout };     // for the tests
