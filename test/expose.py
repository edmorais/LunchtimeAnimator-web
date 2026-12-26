"""Exposure by hand as on Android, where Chrome sets no ISO and tells an old time.   python test/expose.py [hand] [other]"""
import sys
from playwright.sync_api import sync_playwright
from common import serve, check, done, open_page, until, FAKE_CAMERA, PHONE_CAMERA, WB_ANDROID, EX_ANDROID
T = 'window.__lunchtime.'
url = serve(); parts = sys.argv[1:] or ['hand', 'other']
LOOK = "(() => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.drawImage(document.getElementById('screen'), c.width * -2, c.height * -2, 16, 16); return x.getImageData(2, 2, 1, 1).data[1]; })()"
E, I, W = ('.adj[data-id="%s"] ' % n for n in ('exposureTime', 'iso', 'colorTemperature'))
with sync_playwright() as p:
    b = p.chromium.launch(args=FAKE_CAMERA)
    def phone(before='', storage=''):
        q = open_page(b, url, 'phone-390x844', permissions=['camera'], init=';'.join((before, storage, PHONE_CAMERA, WB_ANDROID, EX_ANDROID)))
        q.evaluate(T + "setSetting('osd', false)"); q.evaluate(T + "action('CAMERA')"); q.wait_for_function(T + 'S.camera'); q.click('#tab-camera'); q.click('#btAdjust'); until(q, "document.querySelector('.adj[data-id=colorTemperature]')"); until(q, LOOK + ' > 60'); q.wait_for_timeout(450); return q
    def slide(q, row, v): q.evaluate("([r, v]) => { const f = document.querySelector(r + 'input'); f.value = v; f.dispatchEvent(new Event('input')); }", [row, v])
    def rest(q):          # until the exposure has stopped changing
        q.wait_for_timeout(500); last = None
        for _ in range(30):
            v = (q.evaluate('__iso'), q.evaluate('__time'), q.evaluate(LOOK))
            if v == last: break
            last = v; q.wait_for_timeout(900)
        return v
    near = lambda a, b: abs(a - b) <= 14
    if 'hand' in parts:
        q = phone(); was = q.evaluate(LOOK); q.click(E + '.key'); iso, time, now = rest(q)
        check(near(now, was), 'AUTO off keeps the picture as bright as it was, not black', (was, now, iso, time)); check(abs(time - 333) < 1 and 450 < iso < 850, 'with the time the camera was using', (iso, time)); check(q.inner_text(E + 'output') == '1/30 S' and q.inner_text(I + 'output') == str(iso), 'and both are shown', (q.inner_text(E + 'output'), q.inner_text(I + 'output')))
        slide(q, E, 300); q.wait_for_timeout(700); dark = q.evaluate(LOOK); check(dark < was - 30 and q.evaluate('__iso') == iso, 'then a shorter time is darker: it is by hand', (was, dark, q.evaluate('__iso')))
        slide(q, E, 1000); q.wait_for_timeout(400); check(q.inner_text(E + 'output') == '0.5 S', 'half a second is the longest, or the picture would stand still', q.inner_text(E + 'output'))
        q.click(E + '.key'); q.wait_for_timeout(700); check(near(q.evaluate(LOOK), was) and q.inner_text(E + 'output') == 'AUTO', 'AUTO comes back', q.evaluate(LOOK))
        slide(q, E, 420); iso, time, now = rest(q); check(near(now, was) and iso > 700 and time < 200, 'moving the time from AUTO finds the ISO that goes with it', (was, now, iso, time))
        q.click('#btRevert'); q.wait_for_timeout(700); check(near(q.evaluate(LOOK), was) and q.is_disabled('#btRevert'), 'REVERT brings AUTO back', q.evaluate(LOOK))
        slide(q, E, 420); q.wait_for_timeout(60); q.click('#btRevert'); q.wait_for_timeout(1500); check(near(q.evaluate(LOOK), was) and q.evaluate("document.getElementById('cam').srcObject.getVideoTracks()[0].getSettings().exposureMode") == 'continuous', 'also in the middle of a change', q.evaluate(LOOK))
        slide(q, E, 0); until(q, T + "S.msg.includes('TOO DARK')", 9000); check('TOO DARK' in q.evaluate(T + 'S.msg'), 'a time too short for this light is told of', q.evaluate(T + 'S.msg')); check(not q.errs, 'no errors there', q.errs); q.context.close()
    if 'other' in parts:
        # a camera, often the wide one, that can't do without AUTO
        q = phone("window.__dark = { manual: false, iso: true, time: false }"); was = q.evaluate(LOOK); q.click(E + '.key'); until(q, T + "S.msg.includes('ONLY AUTO')", 9000); q.wait_for_timeout(500); check('ONLY AUTO EXPOSURE' in q.evaluate(T + 'S.msg') and near(q.evaluate(LOOK), was), 'a camera that goes black is put back on AUTO', (q.evaluate(T + 'S.msg'), q.evaluate(LOOK))); q.context.close()
        # held white balance: only once the colours have settled
        q = phone(); q.wait_for_timeout(2200); q.click(W + '.key'); until(q, "__log.some(([t, a]) => a.whiteBalanceMode === 'manual')"); q.evaluate("__log.length = 0; __lunchtime.action('SET', { k: 'size', v: '480' })"); q.wait_for_timeout(700); until(q, "__log.some(([t, a]) => a.whiteBalanceMode === 'manual')", 6000)
        t = q.evaluate("__log.find(([t, a]) => a.whiteBalanceMode === 'manual')?.[0]"); check(t and t > 2400, 'a camera that starts holds its colours only when they have settled', q.evaluate('__log')); q.context.close()
        # what the first versions kept by mistake
        old = 'localStorage.setItem("lunchtime-animator:adjust", JSON.stringify({ "camera2 2, facing back": { want: { whiteBalanceMode: "manual", colorTemperature: 2850, exposureMode: "manual", exposureTime: 20, zoom: 2 }, before: { whiteBalanceMode: "continuous", exposureMode: "continuous", zoom: 1 } } }))'
        q = phone(storage="if (!localStorage.getItem('lunchtime-animator:adjust')) " + old); q.wait_for_timeout(600); check(q.inner_text(W + 'output') == 'AUTO' and q.inner_text(E + 'output') == 'AUTO' and q.inner_text('.adj[data-id="zoom"] output') == '2.0X', "an earlier version's false colours and black exposure are forgotten, the rest is not", (q.inner_text(W + 'output'), q.inner_text(E + 'output'))); q.context.close()
    b.close()
done()
