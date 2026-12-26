"""Shared by the browser tests: a local server for dist/, and check()."""
import functools, http.server, os, pathlib, sys, threading
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding='utf-8')

class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()

class Server(http.server.ThreadingHTTPServer): request_queue_size = 128      # 5 by default: a page asks for more files than that at once

def serve():
    s = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT / 'dist')))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return 'http://localhost:%d/' % s.server_port

SLOW = int(os.environ.get('SLOW', 0))     # ms before every step, to act like GitHub's machine:  SLOW=400 python test/gear.py webkit
fails = 0
def check(ok, what, got=None):
    global fails
    print(('  PASS  ' if ok else '  FAIL  ') + what + ('' if ok or got is None else '   got: %r' % (got,)))
    if not ok: fails += 1
def until(page, js, ms=8000):
    """Waits for the page to get there, however slow the machine; the check that follows says if it never did."""
    try: page.wait_for_function(js, timeout=ms)
    except Exception as e:
        if 'Timeout' not in type(e).__name__: raise
def done(): sys.exit(1 if fails else 0)

VIEWS = {'desk-1440x900': (1440, 900, 1, False), 'laptop-1280x720': (1280, 720, 1, False), 'tablet-820x1180': (820, 1180, 2, True),
         'phone-390x844': (390, 844, 2, True), 'phone-land-844x390': (844, 390, 2, True), 'phone-bar-780x330': (780, 330, 2, True),
         'small-360x640': (360, 640, 2, True)}
# the browser tells late that a window has closed, as it does on a slow machine
LATE_CLOSE = "(() => { const add = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (t, f, o) { return add.call(this, t, t === 'close' && this instanceof HTMLDialogElement ? function (e) { setTimeout(() => f.call(this, e), 600); } : f, o); }; })()"
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
# makes the fake camera answer as a good Android phone would; what it was asked is in __asked
PHONE_CAMERA = """(() => {
  const caps = { exposureMode: ['continuous', 'manual'], exposureTime: { min: 1, max: 10000, step: 1 }, iso: { min: 50, max: 3200, step: 1 }, exposureCompensation: { min: -4, max: 4, step: .1 }, whiteBalanceMode: ['continuous', 'manual'], colorTemperature: { min: 2300, max: 7500, step: 50 },
    focusMode: ['manual', 'single-shot', 'continuous'], focusDistance: { min: .1, max: 5, step: .01 }, zoom: { min: 1, max: 8, step: .1 }, torch: true };
  const first = { exposureMode: 'continuous', exposureTime: 166, iso: 200, exposureCompensation: 0, whiteBalanceMode: 'continuous', colorTemperature: 4800, focusMode: 'continuous', focusDistance: 1.2, zoom: 1, torch: false };
  const P = MediaStreamTrack.prototype, { getCapabilities: gc, getSettings: gs, applyConstraints: ac } = P, st = new WeakMap(), of = (t) => { if (!st.has(t)) st.set(t, { ...first, born: performance.now() }); return st.get(t); };
  window.__asked = []; window.__refuse = '';
  P.getCapabilities = function () { return { ...gc.call(this), ...(performance.now() - of(this).born > 300 ? caps : { exposureMode: undefined, exposureTime: undefined, focusMode: undefined, focusDistance: undefined }) }; };
  P.getSettings = function () { const { born, ...s } = of(this); return { ...gs.call(this), ...s }; };
  P.applyConstraints = async function (c) { __asked.push(JSON.parse(JSON.stringify(c || {}))); const { advanced = [], ...size } = c || {}; await new Promise((r) => setTimeout(r, 40));
    if (__refuse === 'mixed' && advanced.length && size.width) throw new DOMException('Mixing is not supported', 'OverconstrainedError'); if (__refuse === 'all' && advanced.length) throw new DOMException('no', 'OverconstrainedError');
    if (size.width) await ac.call(this, size); if (advanced.length || __refuse === 'forgets') Object.assign(of(this), { ...first }); for (const a of advanced) Object.assign(of(this), a); };
})()"""
# White balance as on phones, on top of PHONE_CAMERA: as Chrome on Android does it, with a lock that stops everything,
# or as in Safari. __android: the presets and the lock this phone has; __shows() tells what the picture looks like.
WB_ANDROID = """(() => { window.__android ||= { has: [2850, 2950, 4250, 4600, 5000, 6000, 7000], lock: true };
  const P = MediaStreamTrack.prototype, { getCapabilities: gc, getSettings: gs, applyConstraints: ac } = P, st = new WeakMap(), of = (t) => { if (!st.has(t)) st.set(t, { mode: 'continuous', temp: 0, awb: 0, locked: false, shows: 0 }); return st.get(t); };
  P.getCapabilities = function () { return { ...gc.call(this), whiteBalanceMode: ['continuous', ...(__android.lock ? ['manual'] : [])], colorTemperature: { min: 2850, max: 7000, step: 50 } }; };
  P.getSettings = function () { const d = of(this); return { ...gs.call(this), whiteBalanceMode: d.awb ? 'manual' : 'continuous', colorTemperature: d.awb }; };
  P.applyConstraints = async function (c) { const d = of(this), a = Object.assign({}, ...(c?.advanced || [])); await ac.call(this, c);
    if (a.whiteBalanceMode) d.mode = a.whiteBalanceMode; if (a.colorTemperature > 0) d.temp = a.colorTemperature;
    if (d.mode === 'continuous') { d.locked = false; d.awb = 0; } else d.locked = true;
    if (d.temp && __android.has.length) d.awb = __android.has.reduce((x, y) => (Math.abs(y - d.temp) < Math.abs(x - d.temp) ? y : x)); if (!d.locked) d.shows = d.awb; };
  window.__shows = () => { const d = of(document.getElementById('cam').srcObject.getVideoTracks()[0]); return d.locked && !d.shows ? 'locked' : d.shows || 'auto'; }; })()"""
# A camera that is as bright as its exposure makes it, like Chrome on Android's: a picture drawn with the light, time and
# ISO there are. Without AUTO it has no ISO until it is told one; the time it tells is old. __light: how bright the set is;
# __iso, __time: what the camera uses. `manual: false` in __dark: it goes black without AUTO, whatever it is told.
EX_ANDROID = """(() => { window.__light ||= 1; window.__dark ||= { manual: true, iso: true, time: true }; window.__log = [];
  const P = MediaStreamTrack.prototype, { getCapabilities: gc, getSettings: gs, applyConstraints: ac } = P, st = new WeakMap(), of = (t) => { if (!st.has(t)) st.set(t, { mode: 'continuous', time: 0, iso: 0, born: performance.now() }); return st.get(t); };
  let cam = null; const AUTO = { time: 333, iso: 640 }, used = () => { const d = of(cam); return d.mode === 'continuous' ? AUTO : __dark.manual ? { time: d.time || 80000, iso: d.iso } : { time: 0, iso: 0 }; };
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 640; c.height = 360;
  setInterval(() => { if (!cam) return; const u = used(); __time = u.time; __iso = u.iso; const l = Math.min(1, .2 * __light * (u.time * u.iso) / (AUTO.time * AUTO.iso)), g = Math.round(255 * l ** (1 / 2.2)); x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(0, 0, 640, 360); }, 30);
  navigator.mediaDevices.getUserMedia = async () => { const s = c.captureStream(30); cam = s.getVideoTracks()[0]; Object.defineProperty(cam, 'label', { value: 'camera2 2, facing back' }); of(cam); return s; };
  P.getCapabilities = function () { return { ...gc.call(this), exposureMode: ['continuous', 'manual'], exposureTime: __dark.time ? { min: .13, max: 300000, step: .1 } : undefined, iso: __dark.iso ? { min: 50, max: 6400, step: 1 } : undefined }; };
  P.getSettings = function () { const d = of(this); return { ...gs.call(this), exposureMode: d.mode, exposureTime: d.time, iso: d.iso }; };
  P.applyConstraints = async function (q) { const d = of(this), a = Object.assign({}, ...(q?.advanced || [])); __log.push([Math.round(performance.now() - d.born), a]); await new Promise((r) => setTimeout(r, 40)); if (q?.width && q?.advanced) throw new DOMException('Mixing is not supported', 'OverconstrainedError'); await ac.call(this, q?.advanced ? q : {});
    d.time ||= AUTO.time; if (a.exposureMode) d.mode = a.exposureMode; if (a.exposureTime) d.time = a.exposureTime; if (a.iso) d.iso = a.iso; }; })()"""
WB_SAFARI = """(() => { const P = MediaStreamTrack.prototype, gc = P.getCapabilities, gs = P.getSettings; P.getCapabilities = function () { return { whiteBalanceMode: ['manual', 'continuous'] }; };
  P.getSettings = function () { const { width, height, deviceId, whiteBalanceMode } = gs.call(this); return { width, height, deviceId, whiteBalanceMode }; }; })()"""
# Chrome's offer to install the app; what became of it is in __offer
OFFER = "(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); window.__offer = 'made'; e.prompt = () => { __offer = 'asked'; }; e.userChoice = Promise.resolve({ outcome: window.__answer || 'accepted' }); dispatchEvent(e); return e.defaultPrevented; })()"
# import(__module('frames.js')) gives a test the module the page is using: the same address, version and all
MODULE = "window.__module = (n) => document.querySelector(`link[href^=\"${n}?\"]`).href"
READY = 'window.__lunchtime?.S.ready'
# `offline`: with the service worker. The other tests go without it, or each page would first store the whole app.
def open_page(browser, url, view, init=None, offline=False, **kw):
    w, h, dpr, touch = VIEWS[view]
    if browser.browser_type.name != 'firefox': kw['is_mobile'] = touch
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr, has_touch=touch, service_workers='allow' if offline else 'block', **kw)
    ctx.add_init_script(MODULE)
    if init: ctx.add_init_script(init)
    pg = ctx.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    pg.on('console', lambda m: pg.errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url); pg.wait_for_function(READY + ' && document.fonts.status === "loaded"')
    return pg
