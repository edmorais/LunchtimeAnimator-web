"""The camera and the saved take.   python test/shoot.py [chromium|firefox|webkit]

Chromium and Firefox bring a pretend camera. WebKit has none here, so there it
is the saved take that is tested, with the test card."""
import sys
from playwright.sync_api import sync_playwright
from common import SLOW, serve, check, done, open_page, until, READY
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
url = serve()
T = 'window.__lunchtime.'
FAKE = {'chromium': dict(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream=device-count=2']),
        'firefox': dict(firefox_user_prefs={'media.navigator.streams.fake': True, 'media.navigator.permission.disabled': True}), 'webkit': {}}[engine]
# what is saved, read past the app
DB = """() => new Promise((ok) => { const r = indexedDB.open('lunchtime-animator'); r.onsuccess = () => { const t = r.result.transaction(['take', 'images', 'thumbs']), o = {};
  t.objectStore('take').get('current').onsuccess = (e) => { o.take = e.target.result; }; t.objectStore('images').getAll().onsuccess = (e) => { o.types = e.target.result.map((x) => x.type); o.bytes = e.target.result.map((x) => x.bytes.byteLength); };
  t.objectStore('images').getAllKeys().onsuccess = (e) => { o.ids = e.target.result; }; t.objectStore('thumbs').getAllKeys().onsuccess = (e) => { o.small = e.target.result; }; t.oncomplete = () => { r.result.close(); ok(o); }; }; })"""
# a frame as the monitor shows it, made small. JPEG softens colour at sharp edges, so single pixels
# prove nothing; over the whole picture the same frame is within 0.5 and the next one is 3 or more away
SEE = """async (i) => { const f = await import(__module('frames.js')), L = window.__lunchtime, id = L.S.take.id(i); L.setSetting('osd', false); L.action('SEEK', i);
  while (!f.ready(id)) { f.picture(id); await new Promise((r) => setTimeout(r, 20)); } for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame);
  const s = document.createElement('canvas'); s.width = 64; s.height = 36; const x = s.getContext('2d'); x.drawImage(document.getElementById('screen'), 0, 0, 64, 36); return [...x.getImageData(0, 0, 64, 36).data]; }"""
# captures, then waits until the live picture is plainly another one: pretend cameras can be slow to change
SHOOT = """async () => { const { drawLive } = await import(__module('camera.js')), s = document.createElement('canvas'); s.width = 64; s.height = 36; const x = s.getContext('2d', { willReadFrequently: true });
  const look = () => { drawLive(x); return x.getImageData(0, 0, 64, 36).data; }, a = look(), end = performance.now() + 9000; window.__lunchtime.action('CAPTURE');
  for (;;) { await new Promise((r) => setTimeout(r, 50)); const b = look(); let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); if (d / a.length > 3) return true; if (performance.now() > end) return d / a.length; } }"""
apart = lambda a, b: sum(abs(x - y) for x, y in zip(a, b)) / len(a)

with sync_playwright() as p:
    b = getattr(p, engine).launch(slow_mo=SLOW, **FAKE)
    pg = open_page(b, url, 'desk-1440x900', **({'permissions': ['camera']} if engine == 'chromium' else {}))
    S = lambda k: pg.evaluate(T + 'S.' + k)
    act = lambda a: pg.click('[data-act="%s"] >> visible=true' % a)
    order = lambda: S('take.order')
    saved = lambda: pg.wait_for_function(T + "S.save === ''")
    msg = lambda: S('msg')
    def running(): pg.wait_for_function(T + 'S.camera && ' + T + 'S.cams.some((c) => c.id === ' + T + 'S.camId)', timeout=8000)
    real = engine != 'webkit'
    def back():
        on = S('camera'); pg.reload(); pg.wait_for_function(READY)
        # Firefox's pretend camera never counts as allowed for good, so there the app must offer START again
        if on and engine == 'firefox': pg.click('#btCall')
        if on: running()

    check(pg.locator('#btCall').is_visible(), 'a first visit offers START CAMERA on the monitor')
    if real:
        pg.click('#btCall'); running()
        check(not pg.locator('#btCall').is_visible() and pg.locator('#btCam').inner_text() == 'STOP', 'START CAMERA starts it, and gets out of the way')
        v = pg.evaluate("[document.getElementById('cam').videoWidth, document.getElementById('cam').videoHeight]")
        check(v == [1280, 720] or engine == 'firefox', 'it gives the picture size asked for', v)
        check(pg.locator('#source option').count() == S('cams.length') + 1 and pg.locator('#source').input_value() == S('camId'), 'the list has every camera and shows the one in use', pg.locator('#source').inner_text())
    else:
        pg.click('#btCall'); pg.wait_for_function(T + 'S.msgBad', timeout=8000); check(not S('camera') and S('source') == 'TEST CARD', 'without a camera it says so and keeps the test card', msg())

    new = [pg.evaluate(SHOOT) for k in range(3)]; check(new == [True] * 3, 'the live picture moves', new)
    saved(); d = pg.evaluate(DB)
    check(d['take']['order'] == order() and d['ids'] == d['small'] == order() and set(d['types']) == {'image/jpeg'}, 'every frame is saved as it is taken', d)
    was, other = pg.evaluate(SEE, 1), pg.evaluate(SEE, 2); o = order()
    back(); check(order() == o, 'after a reload the take is back', order())
    if engine == 'chromium': check(S('camera'), 'and the camera carries on by itself')
    now = pg.evaluate(SEE, 1); check(apart(was, now) < 1 < apart(other, now), 'with the same pictures in it, in their places', (apart(was, now), apart(other, now)))
    act('LIVE'); pg.keyboard.press('Space'); saved(); check(len(set(order())) == 4, 'new frames never reuse an old number', order())
    pg.keyboard.press('Backspace'); saved(); check(len(pg.evaluate(DB)['ids']) == 4, 'a deleted picture stays while UNDO can bring it back')
    back(); act('CAPTURE'); saved(); d = pg.evaluate(DB); check(d['ids'] == sorted(d['take']['order']) and len(d['ids']) == 4, 'and goes once it no longer can', d)

    pg.click('[data-key="quality"] [data-v="lossless"]'); pg.keyboard.press('Space'); saved(); d = pg.evaluate(DB)
    check(d['types'][-1] == 'image/png', 'LOSSLESS saves PNG', d['types']); pg.click('[data-key="quality"] [data-v="high"]')

    # a new take
    n = len(order()); act('NEWTAKE'); check(pg.locator('#ask').is_visible() and str(n) in pg.locator('#askText').inner_text(), 'NEW TAKE asks first', pg.locator('#askText').inner_text())
    pg.keyboard.press('n'); pg.keyboard.press('h'); check(not pg.locator('#help').is_visible(), 'shortcuts rest while it asks')
    pg.keyboard.press('Escape'); check(len(order()) == n and not pg.locator('#ask').is_visible(), 'Esc keeps the take')
    act('NEWTAKE'); pg.keyboard.press('Enter'); check(len(order()) == n, 'so does Enter: the safe answer has the focus')
    act('NEWTAKE'); pg.click('#askYes'); pg.wait_for_function(T + 'S.take.empty'); check(S('take.number') == 2, 'NEW TAKE starts take 2')
    act('UNDO'); check(len(order()) == n and S('take.number') == 1, 'UNDO brings the old take back'); act('REDO')
    act('CAPTURE'); saved(); back(); check(len(order()) == 1 and S('take.number') == 2, 'the new take is the one saved'); act('CAPTURE'); saved(); check(len(pg.evaluate(DB)['ids']) == 2, 'and the old pictures are gone from the device')

    # more frames than fit decoded in memory: 1 second apart is not needed, only different pictures
    if engine == 'chromium':
        pg.evaluate("async () => { for (let i = 0; i < 90; i++) { window.__lunchtime.action('CAPTURE'); await new Promise((r) => setTimeout(r, 12)); } }"); saved()
        pg.keyboard.press('End'); pg.wait_for_timeout(200); pg.keyboard.press('Home'); fetched = pg.evaluate("async () => { const f = await import(__module('frames.js')), t = window.__lunchtime.S.take, end = performance.now() + 8000; while (!f.ready(t.id(0)) && performance.now() < end) await new Promise((r) => setTimeout(r, 20)); return f.ready(t.id(0)); }")
        sharp = pg.evaluate("async () => { const { ready } = await import(__module('frames.js')); const o = window.__lunchtime.S.take.order; return [ready(o[0]), o.filter(ready).length, o.length]; }")
        check(fetched and sharp[1] < sharp[2], 'a long take keeps only part of itself in memory (%d of %d), and fetches the rest' % (sharp[1], sharp[2]), sharp); act('LIVE')

    # no room left
    pg.evaluate("() => { const p = IDBObjectStore.prototype; window.__put = p.put; p.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; }")
    act('CAPTURE'); pg.wait_for_function(T + "S.save === 'failed'"); check('NO SPACE' in msg() and pg.locator('[data-ann=save]').inner_text() == 'NOT SAVED', 'a full device says NOT SAVED, and it stays lit', msg())
    pg.evaluate("() => { IDBObjectStore.prototype.put = window.__put; }"); act('CAPTURE'); saved(); d = pg.evaluate(DB); check(sorted(d['ids']) == sorted(order()), 'once there is room, the next save catches up')

    # two windows
    two = pg.context.new_page(); two.goto(url); two.wait_for_selector('#elsewhere[open]', timeout=6000); check(not two.evaluate(T + 'S.ready'), 'a second window does not touch the take')
    two.keyboard.press('Escape'); two.wait_for_timeout(100); check(two.locator('#elsewhere').is_visible(), 'and cannot be waved away')
    two.click('#takeOver'); two.wait_for_function(READY, timeout=6000); check(two.evaluate(T + 'S.take.order') == order(), 'USE IT HERE takes the take over')
    pg.wait_for_selector('#elsewhere[open]', timeout=4000); check(not S('ready') and not S('camera'), 'and the first window lets go of it and of the camera'); two.close()
    pg.click('#takeOver'); pg.wait_for_function("window.__lunchtime?.S.ready", timeout=6000)

    if engine == 'chromium':
        running(); ids = [c['id'] for c in S('cams')]; other = [i for i in ids if i != S('camId')][0]
        pg.select_option('#source', other); pg.wait_for_function(T + 'S.camId === %r' % other); running(); check(pg.locator('#source').input_value() == other, 'another camera can be chosen')
        n = len(order()); pg.click('[data-key="size"] [data-v="480"]'); running(); pg.wait_for_function("document.getElementById('cam').videoWidth === 640")
        act('CAPTURE'); check(len(order()) == n and 'SET CROP TO 16:9' in msg(), 'a picture of another shape is refused', msg())
        pg.click('[data-key="size"] [data-v="1080"]'); pg.wait_for_function("document.getElementById('cam').videoWidth === 1920"); running(); act('CAPTURE')
        sz = pg.evaluate("async () => { const { size } = await import(__module('frames.js')); const o = window.__lunchtime.S.take.order, e = size(o.at(-1)); return [e.w, e.h]; }")
        check(len(order()) == n + 1 and sz == [1280, 720], 'the same shape at another size is fitted to the take', sz)
        pg.evaluate("document.getElementById('cam').srcObject.getVideoTracks()[0].onended()"); check(not S('camera') and 'DISCONNECTED' in msg(), 'a camera that is unplugged gives way to the test card', msg())
        pg.evaluate("navigator.mediaDevices.dispatchEvent(new Event('devicechange'))"); running(); check(True, 'and comes back when it is plugged in again')
        act('CAMERA'); check(not S('camera'), 'STOP stops it'); back(); pg.wait_for_timeout(300); check(not S('camera'), 'and it stays off'); saved()
        pg.keyboard.press('c'); running(); pg.keyboard.press('c'); check(pg.evaluate("document.activeElement.id") == 'source', 'C starts the camera, then goes to the list')
        pg.keyboard.press('Escape'); pg.select_option('#source', 'test'); check(not S('camera') and not pg.locator('#btCall').is_visible(), 'TEST CARD can be chosen, and then START is not offered'); saved()
    check(not pg.errs, 'no errors on the page', pg.errs)

    if engine == 'chromium':
        # a phone that is turned: a stream whose shape changes
        ph = open_page(b, url, 'phone-390x844'); Q = lambda k: ph.evaluate(T + 'S.' + k)
        ph.evaluate("""() => { const c = window.__c = document.createElement('canvas'); c.width = 720; c.height = 1280; const x = c.getContext('2d');
          setInterval(() => { x.fillStyle = '#' + (Math.random() * 4095 | 0).toString(16).padStart(3, '0'); x.fillRect(0, 0, c.width, c.height); }, 40); navigator.mediaDevices.getUserMedia = async () => c.captureStream(30); }""")
        ph.click('#btCall'); ph.wait_for_function(T + 'S.camera'); until(ph, "(() => { const r = document.getElementById('screen').getBoundingClientRect(); return Math.abs(r.width / r.height / (720 / 1280) - 1) < .02; })()"); r = ph.locator('#screen').bounding_box()
        check(abs(r['width'] / r['height'] - 720 / 1280) < .02 and r['height'] > 280, 'an upright phone gives an upright monitor', r); q = ph.evaluate("[document.querySelector('.display').scrollHeight - document.querySelector('.display').clientHeight, document.getElementById('panels').clientHeight]"); check(q[0] <= 0 and q[1] >= 100, 'and nothing is squeezed for it', q); ph.click('[data-act=CAPTURE]')
        ph.wait_for_timeout(300); ph.screenshot(path='shots/phone-upright.png')
        ph.evaluate("() => { window.__c.width = 1280; window.__c.height = 720; }"); ph.wait_for_function("document.getElementById('cam').videoWidth === 1280"); ph.click('[data-act=CAPTURE]')
        check(len(Q('take.order')) == 1 and 'TURN THE PHONE BACK, OR SET CROP TO 9:16' in ph.locator('#osdBL').inner_text(), 'turned mid-take, it asks to turn back and captures nothing', Q('msg')); check(not ph.errs, 'no errors on the phone', ph.errs); ph.wait_for_timeout(200); ph.screenshot(path='shots/phone-turned.png')
        # a wide film from an upright phone, and turning it no longer matters
        last = "async () => { const { size } = await import(__module('frames.js')); const o = window.__lunchtime.S.take.order, e = size(o.at(-1)); return [e.w, e.h]; }"
        ph.evaluate("() => { window.__c.width = 720; window.__c.height = 1280; const t = document.getElementById('cam').srcObject.getVideoTracks()[0]; t.applyConstraints = async (c) => { window.__asked = c; }; }"); ph.wait_for_function("document.getElementById('cam').videoWidth === 720")
        ph.evaluate(T + "action('NEWTAKE')"); ph.click('#askYes'); ph.click('#tab-camera'); ph.click('[data-key="crop"] [data-v="16:9"]'); until(ph, "(() => { const r = document.getElementById('screen').getBoundingClientRect(); return Math.abs(r.width / r.height / (16 / 9) - 1) < .02; })()"); r = ph.locator('#screen').bounding_box()
        check(abs(r['width'] / r['height'] - 16 / 9) < .02, 'CROP 16:9 gives an upright phone a wide monitor', r)
        a = ph.evaluate('window.__asked'); check(a and a['height']['ideal'] >= 1280 and a['width']['ideal'] >= 2275, 'and asks the camera for a larger picture, to stay sharp', a)
        ph.click('[data-act=CAPTURE]'); check(ph.evaluate(last) == [720, 404], 'the frame has the shape of the crop', ph.evaluate(last)); ph.screenshot(path='shots/phone-crop.png')
        ph.evaluate("() => { window.__c.width = 2160; window.__c.height = 3840; }"); ph.wait_for_function("document.getElementById('cam').videoWidth === 2160"); ph.wait_for_timeout(100); check(not ph.locator('#osdBL.bad').is_visible(), 'a larger picture in the same crop still fits the take')
        ph.evaluate("() => { window.__c.width = 1920; window.__c.height = 1080; }"); ph.wait_for_function("document.getElementById('cam').videoWidth === 1920"); ph.click('[data-act=CAPTURE]'); check(len(Q('take.order')) == 2, 'with a crop the phone can be turned mid-take', Q('msg'))
        ph.evaluate(T + "action('NEWTAKE')"); ph.click('#askYes'); ph.click('[data-act=CAPTURE]'); check(ph.evaluate(last) == [1280, 720], 'a large picture is brought down to the size chosen', ph.evaluate(last))
        # the user says no (the test browser can't ask, so the answer is given for it)
        no = open_page(b, url, 'phone-390x844'); no.evaluate("() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; }")
        no.click('#btCall'); no.wait_for_function(T + 'S.msgBad')
        check('BLOCKED' in no.locator('#osdBL').inner_text() and no.locator('#btCall').is_enabled(), 'a refused camera says what to do, and can be tried again', no.evaluate(T + 'S.msg')); no.wait_for_timeout(150); no.screenshot(path='shots/phone-blocked.png')
    b.close()
done()
