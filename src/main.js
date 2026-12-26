import { S, set, setSetting } from './state.js';
import { Take } from './take.js';
import { action, say, begin, refresh, tick } from './actions.js';
import { draw } from './monitor.js';
import { startKeyboard, pollPads, meaning } from './input.js';
import { startRemote, onRemote } from './remote.js';
import { onAdjust } from './adjust.js';
import { startExportWindow, onExport } from './export-window.js';
import { startUI, layout, drawStrip } from './ui.js';
import { onInstall, takeUpdate, startOffline } from './install.js';
import { claim } from './store.js';
import { restore, onFrames } from './frames.js';
import { onCamera, brightness, resumeCamera, startCamera, stopCamera } from './camera.js';
import { elsewhere, takingOver } from './dialogs.js';

window.__lunchtime = { S, set, setSetting, action, layout };     // for the tests

startUI();
startKeyboard();
startRemote();
onRemote({ changed: refresh, shoot: () => action('CAPTURE'), others: meaning });
onAdjust({ changed: refresh, say, restart: () => startCamera(), look: brightness });
onExport({ changed: refresh, say });
startExportWindow();
onInstall({ changed: refresh, say });
(function frame(now) { pollPads(); tick(now); draw(now); requestAnimationFrame(frame); })(performance.now());

const MB = 1e6;
async function checkSpace() {
  const { quota, usage } = await navigator.storage?.estimate?.() || {};
  if (quota && quota - usage < 200 * MB) say(`SPACE IS LOW: ${Math.max(0, Math.round((quota - usage) / MB))} MB LEFT`, true, 7000);
}
let saved = 0;
onCamera({ changed: refresh, say });
onFrames({
  onThumb: () => requestAnimationFrame(drawStrip),
  onTrouble: (e) => { console.warn('Not saved:', e); say(e?.name === 'QuotaExceededError' ? 'NOT SAVED: NO SPACE LEFT' : 'NOT SAVED: STORAGE FAILED', true, 7000); },
  onSaved: (n) => {
    refresh();
    if (!n) return;
    if (!saved) navigator.storage?.persist?.().catch(() => {});     // ask the browser not to clear it by itself
    if (Math.floor(saved / 10) !== Math.floor((saved += n) / 10)) checkSpace();
  },
});
addEventListener('beforeunload', (e) => { if (S.exporting || (S.ready && S.save && !S.take.empty)) e.preventDefault(); });

if (await takeUpdate()) await new Promise(() => {});     // the page is loading again
startOffline();
if (!await claim(takingOver(), () => { S.ready = false; S.save = 'off'; stopCamera(false); elsewhere(); })) elsewhere();
else {
  let late;
  try {
    const data = await Promise.race([restore(), new Promise((_, no) => { late = setTimeout(() => no(new Error('Storage does not answer')), 6000); })]);
    if (data) S.take = new Take(data);
  } catch (e) {
    console.warn('Storage:', e);
    S.save = 'off';
    say('FRAMES ARE NOT BEING SAVED', true, 10000);
  }
  clearTimeout(late);
  begin();
  checkSpace().catch(() => {});
  await resumeCamera();
}
