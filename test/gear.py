"""Self-timer, time-lapse, keep-awake, remotes, gamepads and the camera's adjustments.   python test/gear.py [chromium|firefox|webkit]"""
import sys
from playwright.sync_api import sync_playwright
from common import SLOW, serve, check, done, open_page, until, READY, FAKE_CAMERA, PHONE_CAMERA
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
url = serve()
T = 'window.__lunchtime.'
# a gamepad to press, a screen lock and headset buttons that note what was asked of them
INIT = """(() => { const pad = { index: 0, connected: true, mapping: 'standard', buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
  window.__pad = pad; window.__pads = []; Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => window.__pads });
  window.__press = async (i) => { window.__pads = [pad]; pad.buttons[i] = { pressed: true, value: 1 }; for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame); pad.buttons[i] = { pressed: false, value: 0 }; for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame); };
  window.__locks = 0; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { __locks++; const l = new EventTarget(); l.release = async () => { __locks--; l.dispatchEvent(new Event('release')); }; return l; } } });
  window.__media = {}; if (window.MediaSession) MediaSession.prototype.setActionHandler = (k, f) => { __media[k] = f; }; HTMLMediaElement.prototype.play = async function () {};
})()"""
with sync_playwright() as p:
    b = getattr(p, engine).launch(slow_mo=SLOW, **(dict(args=FAKE_CAMERA) if engine == 'chromium' else {}))
    pg = open_page(b, url, 'desk-1440x900', init=INIT)
    S = lambda k, q=None: (q or pg).evaluate(T + 'S.' + k)
    n = lambda q=None: S('take.size', q)
    act = lambda a, q=None: (q or pg).click('[data-act="%s"] >> visible=true' % a)
    put = lambda q=None, **kw: [(q or pg).evaluate("([k, v]) => { window.__lunchtime.setSetting(k, v); window.__lunchtime.action('SET', { k, v }); }", [k, v]) for k, v in kw.items()]
    label = lambda: pg.inner_text('#capLabel')
    # does an action and reads the page after two redraws and `ms`, all in one step: messages don't stay for a slow machine
    snap = lambda a, ms=0: pg.evaluate("async ([a, ms]) => { const L = window.__lunchtime, S = L.S, t = (i) => document.getElementById(i).textContent; L.action(a); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); const o = { lapse: S.lapse, lapsing: S.lapsing, mode: S.mode, n: S.take.size, count: S.count, note: t('note'), lcd: t('rdMsg'), osd: t('osdTL'), label: t('capLabel') }; await new Promise((r) => setTimeout(r, ms)); return { ...o, later: S.take.size }; }", [a, ms])

    # self-timer
    pg.click('[data-key="timer"] [data-v="10"]'); act('CAPTURE'); check(n() == 0 and 1 <= int(pg.inner_text('#count')) <= 10 and label() == 'CANCEL', 'with the self-timer, CAPTURE counts down', (n(), pg.inner_text('#count'), label()))
    pg.screenshot(path='shots/%s-timer.png' % engine); act('CAPTURE'); check(S('count') == 0 and not pg.is_visible('#count') and label() == 'CAPTURE', 'pressed again, it cancels'); pg.click('[data-key="timer"] [data-v="2"]')
    late = pg.evaluate("async () => { const L = window.__lunchtime; L.action('CAPTURE'); L.action('CAPTURE'); await new Promise((r) => setTimeout(r, 2400)); return L.S.take.size; }"); check(late == 0, 'and nothing is captured later', late)
    t = pg.evaluate("async () => { const L = window.__lunchtime, t = performance.now(); L.action('CAPTURE'); while (!L.S.take.size && performance.now() - t < 9000) await new Promise(requestAnimationFrame); return performance.now() - t; }"); check(1950 < t < 3500 and n() == 1, 'left alone, it captures one frame after two seconds', t)
    pg.click('[data-key="timer"] [data-v="10"]'); act('CAPTURE'); pg.keyboard.press('ArrowLeft'); until(pg, T + 'S.count === 0'); check(n() == 1 and S('mode') == 'review' and S('msg') == 'TIMER STOPPED', 'going to another frame stops the timer', (n(), S('mode'), S('msg')))
    pg.click('[data-key="timer"] [data-v="0"]')

    # time-lapse
    pg.fill('input[data-key="interval"]', '60'); r = pg.evaluate("[__lunchtime.set.interval, document.querySelector('[data-key=interval]').previousElementSibling.textContent]"); check(r == [60, '60.0 S'], 'INTERVAL goes up to a minute', r); pg.evaluate('document.activeElement.blur()')
    put(interval=0.5); k = n(); r = snap('LAPSE', 1200); check(r['lapse'] and not r['lapsing'] and r['mode'] == 'live', 'TIME-LAPSE gets it ready, on the live picture', r); check(r['note'] == '' and 'PRESS CAPTURE' in r['lcd'] and 'READY' in r['osd'], 'the display and the text say so, and nothing covers the picture', r)
    check(r['later'] == k, 'nothing is captured until then', r); pg.keyboard.press('t'); check(not S('lapse'), 'T switches it off'); pg.keyboard.press('t'); check(S('lapse'), 'and on')
    r = snap('CAPTURE'); check(r['lapsing'] and r['n'] > k and r['label'] == 'STOP' and 'PRESS STOP' in r['note'], 'CAPTURE starts it with a first frame, and becomes STOP', r)
    until(pg, T + 'S.take.size >= %d' % (k + 3)); check(n() >= k + 3, 'it captures by itself', n() - k); check(pg.evaluate('__locks') == 1, 'and keeps the screen on')
    check(pg.inner_text('#osdTL').find('LAPSE') >= 0 and 'on' in pg.locator('[data-ann=lapse]').get_attribute('class'), 'the display says so')
    pg.keyboard.press('ArrowLeft'); k = n(); pg.wait_for_timeout(1300); check(n() == k and 'WAITING' in pg.inner_text('#osdTL'), 'it waits while another frame is looked at', (n() - k, pg.inner_text('#osdTL')))
    act('LIVE'); pg.evaluate(T + "action('NEWTAKE')"); k = n(); pg.wait_for_timeout(1300); check(n() == k, 'and while the app asks something'); pg.click('#askNo'); until(pg, T + 'S.take.size > %d' % k); check(n() > k, 'then goes on')
    r = pg.evaluate("""async () => { const a = await import(__module('actions.js')), S = window.__lunchtime.S, n = S.take.size, t = performance.now(); a.tick(t + 60000); const one = S.take.size - n; a.tick(t + 60100); const two = S.take.size - n; a.tick(t + 60620); return [one, two, S.take.size - n]; }""")
    check(r == [0, 0, 1], 'back from the background it starts a new interval, with no burst of frames', r)
    r = snap('CAPTURE', 900); k = r['n']; check(r['later'] == k and r['lapse'] and not r['lapsing'] and r['label'] == 'CAPTURE' and 'STOPPED' in r['note'], 'CAPTURE again stops it, and it stays ready', r); act('CAPTURE'); check(S('lapsing'), 'the key on the page starts it'); pg.keyboard.press('Space'); check(not S('lapsing'), 'and Space stops it'); k = n()
    put(timer=2); r = snap('CAPTURE'); check(r['count'] > 0 and not r['lapsing'] and r['n'] == k, 'with the self-timer it counts down first', r); until(pg, T + 'S.lapsing && ' + T + 'S.take.size > %d' % (k + 1)); check(S('lapsing') and n() > k + 1, 'and then begins', n() - k); put(timer=0)
    pg.keyboard.press('t'); k = n(); pg.wait_for_timeout(900); check(n() == k and not S('lapse') and not S('lapsing'), 'T switches it off'); until(pg, '__locks === 0'); check(pg.evaluate('__locks') == 0, 'and the screen may sleep again', pg.evaluate('__locks'))

    # a remote
    act('REMOTE'); pg.screenshot(path='shots/%s-remote.png' % engine); k = n(); pg.keyboard.press('PageDown'); check('PAGE DOWN' in pg.inner_text('#remoteNow') and n() == k, 'SET REMOTE KEY takes the next key and captures nothing', pg.inner_text('#remoteNow'))
    pg.click('#remoteClose'); check('PAGE DOWN' in pg.inner_text('#btRemote'), 'the key in the panel shows it', pg.inner_text('#btRemote')); pg.keyboard.press('PageDown'); check(n() == k + 1, 'and that key captures')
    pg.wait_for_function(T + "S.save === ''"); pg.reload(); pg.wait_for_function(READY); k = n(); pg.keyboard.press('PageDown'); check(n() == k + 1, 'after a reload too')
    act('REMOTE'); pg.keyboard.press('z'); check('undo' in pg.inner_text('#remoteMsg'), 'it says what the key did before', pg.inner_text('#remoteMsg')); pg.click('#remoteClose'); pg.keyboard.press('z'); check(n() == k + 2, 'which it no longer does')
    act('REMOTE'); pg.keyboard.press('Enter'); check(pg.is_visible('#remote') and 'ENTER' in pg.inner_text('#remoteNow'), 'a remote that sends Enter can be set', pg.inner_text('#remoteNow')); pg.click('#remoteClose'); pg.focus('[data-act=UNDO]'); k = n(); pg.keyboard.press('Enter'); check(n() == k + 1, 'and captures, whatever has the focus', n() - k)
    act('REMOTE'); pg.keyboard.press(' '); pg.click('#remoteClear'); check(pg.inner_text('#remoteNow') == 'NONE', 'CLEAR forgets it'); pg.keyboard.press('Escape'); check(not pg.is_visible('#remote') and pg.evaluate(T + 'set.remote') == '', 'Esc closes the window and is never the remote'); k = n(); pg.keyboard.press('Space'); check(n() == k + 1, 'Space still captures')
    # a gamepad
    k = n(); pg.evaluate('__press(0)'); check(n() == k + 1, 'A on a gamepad captures, even as its first press', n() - k); pg.evaluate('__press(7)'); check(n() == k + 2, 'a trigger too')
    h = S('take.head'); pg.evaluate('__press(14)'); check(S('take.head') == h - 1 and S('mode') == 'review', 'the cross steps'); pg.evaluate('__press(1)'); check(S('mode') == 'live', 'B goes live'); pg.evaluate('__press(4)'); check(n() == k + 2, 'other buttons do nothing')
    act('REMOTE'); pg.evaluate('__press(4)'); check(pg.inner_text('#remoteNow') == 'GAMEPAD 5' and n() == k + 2, 'unless one is set as the remote', pg.inner_text('#remoteNow')); pg.click('#remoteClose'); pg.evaluate('__press(4)'); check(n() == k + 3, 'then it captures')
    pg.evaluate("__pad.mapping = ''"); pg.evaluate('__press(1)'); check(n() == k + 4, 'on a pad the browser does not know, every button captures')
    # a headset
    if pg.evaluate("'mediaSession' in navigator"):
        act('REMOTE'); pg.click('#headset'); until(pg, "typeof __media.pause === 'function'"); k = n(); pg.evaluate('__media.pause?.()'); check('works' in pg.inner_text('#remoteMsg') and n() == k, 'a headset button is tried in the window', (pg.inner_text('#remoteMsg'), pg.evaluate('Object.keys(__media)'), pg.errs)); pg.click('#remoteClose'); pg.evaluate('__media.pause?.()'); check(n() == k + 1, 'then captures')
        act('REMOTE'); pg.click('#headset'); until(pg, '__media.pause === null'); check(pg.evaluate('__media.pause') is None, 'and can be switched off'); pg.click('#remoteClose')
    pg.keyboard.press('a'); check(S('msg') == 'START THE CAMERA FIRST' and not S('adjust'), 'the test card has nothing to adjust')
    check(not pg.errs, 'no errors on the page', pg.errs); pg.context.close()

    if engine == 'chromium':
        ph = open_page(b, url, 'phone-390x844', permissions=['camera'], init=INIT + ';' + PHONE_CAMERA)
        now = lambda k: ph.evaluate("(k) => document.getElementById('cam').srcObject.getVideoTracks()[0].getSettings()[k]", k)
        row = lambda i: '.adj[data-id="%s"] ' % i
        slide = lambda i, v: ph.evaluate("([i, v]) => { const f = document.querySelector(`.adj[data-id=${i}] input`); f.value = v; f.dispatchEvent(new Event('input')); }", [i, v])
        waits = lambda k, v: until(ph, "document.getElementById('cam').srcObject.getVideoTracks()[0].getSettings()['%s'] === %s" % (k, repr(v) if isinstance(v, str) else str(v).lower()), 4000)
        text = lambda i: ph.inner_text(row(i) + 'output')
        def start(): ph.evaluate(T + "action('CAMERA')"); ph.wait_for_function(T + 'S.camera')
        start(); check(ph.evaluate('__locks') == 1, 'a running camera keeps the screen on', ph.evaluate('__locks')); ph.click('#tab-camera'); ph.click('#btAdjust'); until(ph, "document.querySelectorAll('.adj').length === 7")
        check(ph.locator('.adj').count() == 7 and not ph.is_visible('#p-camera'), 'ADJUST shows what the camera offers, though it tells late', ph.locator('.adj').count()); check(text('exposureTime') == 'AUTO' and text('colorTemperature') == 'AUTO' and text('zoom') == '1.0X', 'and how it is set', (text('exposureTime'), text('zoom')))
        # a finger on the faders: scrolling over them or touching them changes nothing, only a drag sideways does
        cdp = ph.context.new_cdp_session(ph); look = lambda: ph.evaluate("[...document.querySelectorAll('.adj input')].map((f) => f.value)"); down = lambda: ph.evaluate("document.getElementById('panels').scrollTop")
        def swipe(q, dx, dy, at=.7):
            r = ph.locator(q).bounding_box(); x, y = r['x'] + r['width'] * at, r['y'] + r['height'] / 2; go = lambda t, *pt: cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [dict(x=pt[0], y=pt[1])] if pt else []})
            go('touchStart', x, y)
            for k in range(1, 11): (dx or dy) and go('touchMove', x + dx * k / 10, y + dy * k / 10); ph.wait_for_timeout(16)
            go('touchEnd'); ph.wait_for_timeout(350)
        was = look(); swipe(row('iso') + 'input', 0, -120); check(look() == was and down() > 60, 'scrolling with a finger on a fader scrolls, and changes nothing', (was, look(), down()))
        swipe(row('zoom') + 'input', 14, 110); check(look() == was, 'nor does a slanted scroll', (was, look())); ph.evaluate("document.getElementById('panels').scrollTop = 0"); swipe(row('iso') + 'input', 0, 0); check(look() == was, 'nor a tap', (was, look()))
        swipe(row('exposureCompensation') + 'input', 60, 4, .2); v = look(); check(v[2] != was[2] and v[:2] + v[3:] == was[:2] + was[3:] and 500 < float(v[2]) < 750, 'a drag sideways moves that fader, by as much as the finger', (was, v)); ph.click('#btRevert'); waits('exposureCompensation', 0)
        size = (now('width'), now('height')); ph.click(row('exposureTime') + '.key'); waits('exposureMode', 'manual'); check(now('exposureMode') == 'manual' and now('exposureTime') == 166 and now('iso') == 200, 'AUTO off keeps the light as it is', (now('exposureTime'), now('iso'))); check(text('exposureTime') == '1/60 S', 'and says the time', text('exposureTime'))
        slide('colorTemperature', 500); waits('whiteBalanceMode', 'manual'); check(now('whiteBalanceMode') == 'manual' and 4850 <= now('colorTemperature') <= 4950 and now('exposureMode') == 'manual', 'a fader takes white balance off AUTO, and exposure stays', (now('colorTemperature'), now('exposureMode')))
        for v in range(0, 1001, 100): slide('exposureTime', v)
        waits('exposureTime', 10000); check(now('exposureTime') == 10000 and text('exposureTime') == '1.0 S', 'dragging a fader ends where the finger does', now('exposureTime')); slide('exposureTime', 500); waits('exposureTime', 100)
        check((now('width'), now('height')) == size, 'the picture size stays', (now('width'), now('height')))
        ph.click('#tab-shoot'); check(ph.is_visible('#p-shoot') and not ph.is_visible('#p-adjust'), 'other tabs can be used meanwhile'); ph.click('#tab-camera'); check(ph.is_visible('#p-adjust'), 'and ADJUST is still there'); ph.click(row('torch') + '.key'); waits('torch', True); check(now('torch') is True, 'the light goes on')
        ph.click('#btDone'); check(ph.is_visible('#p-camera') and not ph.is_visible('#p-adjust'), 'DONE brings the settings back'); ph.click('[data-key="size"] [data-v="480"]'); ph.wait_for_function(T + 'S.camera && !' + T + 'S.starting'); waits('exposureTime', 100); check(now('exposureTime') == 100 and now('exposureMode') == 'manual', 'a camera started again is adjusted as before', (now('exposureTime'), now('exposureMode'))); check(now('torch') is False, 'except the light')
        ph.evaluate("__refuse = 'forgets'"); ph.click('[data-key="crop"] [data-v="16:9"]'); ph.evaluate(T + "action('SET', { k: 'crop', v: '9:16' })"); ph.wait_for_timeout(300); waits('exposureTime', 100); check(now('exposureTime') == 100, 'a new crop size does not undo it', now('exposureTime')); ph.evaluate("__refuse = ''")
        ph.reload(); ph.wait_for_function(READY)
        if not S('camera', ph): until(ph, T + 'S.camera')
        waits('exposureTime', 100); check(now('exposureTime') == 100 and now('colorTemperature') > 4800, 'nor does a reload', (now('exposureTime'), now('colorTemperature')))
        ph.click('#tab-camera'); ph.click('#btAdjust'); ph.click('#btRevert'); waits('exposureMode', 'continuous'); check(now('exposureMode') == 'continuous' and now('whiteBalanceMode') == 'continuous' and ph.is_disabled('#btRevert'), 'REVERT puts everything back', (now('exposureMode'), now('whiteBalanceMode')))
        ph.evaluate("__refuse = 'mixed'"); slide('zoom', 500); waits('zoom', 4.5); check(now('zoom') == 4.5, 'a browser that wants two calls gets two', now('zoom')); ph.evaluate("__refuse = 'all'"); slide('zoom', 900); until(ph, T + "S.msg === 'THE CAMERA REFUSED THAT'"); check('REFUSED' in S('msg', ph) and text('zoom') == '4.5X', 'a refusal is told, and the fader shows the truth', (S('msg', ph), text('zoom')))
        ph.keyboard.press('Escape'); check(not S('adjust', ph), 'Esc closes ADJUST'); ph.evaluate("__refuse = ''")
        # a time-lapse with the camera doesn't go on with the test card
        put(ph, interval=0.5); ph.evaluate(T + "action('LAPSE')"); ph.evaluate(T + "action('CAPTURE')"); until(ph, T + 'S.take.size > 1'); ph.evaluate("(async () => (await import(__module('camera.js'))).stopCamera(false))()"); k = n(ph); ph.wait_for_timeout(1200); check(n(ph) == k and S('lapsing', ph), 'without its camera the time-lapse waits', n(ph) - k); start(); until(ph, T + 'S.take.size > %d' % k); check(n(ph) > k, 'and goes on when it is back'); check(not ph.errs, 'no errors on the phone', ph.errs)
        # what the fake camera itself can do, without pretending
        rl = open_page(b, url, 'laptop-1280x720', permissions=['camera']); rl.evaluate(T + "action('CAMERA')"); rl.wait_for_function(T + 'S.camera'); rl.keyboard.press('a'); until(rl, "document.querySelectorAll('.adj').length === 2"); rl.focus(row('exposureTime') + 'input'); rl.keyboard.press('End')
        real = "document.getElementById('cam').srcObject.getVideoTracks()[0].getSettings()"; until(rl, real + '.exposureTime === 100'); check(rl.evaluate(real + '.exposureTime') == 100 and rl.evaluate(real + '.width') == 1280, "Chromium's own fake camera takes the exposure and keeps its size", rl.evaluate(real)); check(not rl.errs, 'no errors on the computer', rl.errs)
    b.close()
done()
