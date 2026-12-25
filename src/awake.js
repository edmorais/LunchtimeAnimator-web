// Keeps the screen on while a camera runs: a phone on a stand is not touched for
// minutes, and a sleeping screen stops the camera.
let want = false, lock = null, busy = false;

async function settle() {
  if (busy || document.hidden || want === !!lock) return;
  busy = true;
  try {
    if (want) {
      const l = lock = await navigator.wakeLock.request('screen');
      l.addEventListener('release', () => { if (lock === l) lock = null; });     // the system takes it back when the page is hidden
    } else { const l = lock; lock = null; await l.release(); }
  } catch { busy = false; return; }  // not here, or the battery is low
  busy = false;
  settle();                          // it may have changed meanwhile
}
export function awake(on) { if (on !== want) { want = on; settle(); } }
// Will the screen stay on? Asked a moment after awake(true).
export const isAwake = () => !!lock;
document.addEventListener('visibilitychange', settle);
