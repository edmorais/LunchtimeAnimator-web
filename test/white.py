"""White balance as phones do it: Android's presets, and Safari, which can only hold it.   python test/white.py"""
from playwright.sync_api import sync_playwright
from common import serve, check, done, open_page, until, FAKE_CAMERA, PHONE_CAMERA, WB_ANDROID, WB_SAFARI
T = 'window.__lunchtime.'
url = serve()
with sync_playwright() as p:
    b = p.chromium.launch(args=FAKE_CAMERA)
    # white balance on phones: presets that stay on, a camera that only holds, and one with no presets
    def phone(init): p = open_page(b, url, 'phone-390x844', permissions=['camera'], init=PHONE_CAMERA + ';' + init); p.evaluate(T + "action('CAMERA')"); p.wait_for_function(T + 'S.camera'); p.click('#tab-camera'); p.click('#btAdjust'); until(p, "document.querySelector('.adj[data-id=colorTemperature]')"); p.wait_for_timeout(450); return p
    W = '.adj[data-id="colorTemperature"] '; says = lambda p: p.inner_text(W + 'output'); shows = lambda p: p.evaluate('__shows()'); auto = lambda p: p.click(W + '.key')
    def warm(p, v, end): p.evaluate("(v) => { const f = document.querySelector('.adj[data-id=colorTemperature] input'); f.value = v; f.dispatchEvent(new Event('input')); }", v); until(p, '__shows() === %d' % end, 4000); p.wait_for_timeout(120)
    an = phone(WB_ANDROID); check(says(an) == 'AUTO' and shows(an) == 'auto', 'an Android phone starts on AUTO', (says(an), shows(an))); auto(an); until(an, "__shows() === 'locked'", 4000); an.wait_for_timeout(120); check(shows(an) == 'locked' and says(an) == 'HELD', 'AUTO off holds the colours there are, and makes nothing up', (shows(an), says(an)))
    warm(an, 1000, 7000); check(says(an) == '7000 K' and shows(an) == 7000, 'the fader changes the picture, though it was held', (says(an), shows(an))); warm(an, 500, 4600); check(says(an) == '4600 K' and round(float(an.input_value(W + 'input'))) == 500, 'each step is one of the presets', (says(an), an.input_value(W + 'input')))
    an.screenshot(path='shots/white-android.png'); an.focus(W + 'input'); an.keyboard.press('ArrowRight'); until(an, '__shows() === 5000', 4000); check(shows(an) == 5000, 'an arrow key goes to the next', shows(an)); auto(an); until(an, "__shows() === 'auto'", 6000); an.wait_for_timeout(600); check(shows(an) == 'auto' and says(an) == 'AUTO' and an.is_visible(W), 'AUTO comes back, which takes a new start of the camera', (shows(an), says(an)))
    warm(an, 0, 2850); an.click('#btRevert'); until(an, "__shows() === 'auto'", 6000); an.wait_for_timeout(600); check(shows(an) == 'auto' and says(an) == 'AUTO' and an.is_disabled('#btRevert'), 'REVERT too', (shows(an), says(an))); check(not an.errs, 'no errors there', an.errs); an.context.close()
    an = phone('window.__android = { has: [4250, 5000], lock: false };' + WB_ANDROID); auto(an); until(an, '__shows() === 5000', 4000); an.wait_for_timeout(120); check(says(an) == '5000 K', 'a phone that cannot hold goes to daylight', says(an)); warm(an, 0, 4250); check(says(an) == '4250 K' and shows(an) == 4250, 'and says the preset it took', says(an)); an.context.close()
    an = phone('window.__android = { has: [], lock: true };' + WB_ANDROID); an.evaluate(T + "action('ADJ', { id: 'colorTemperature', v: 1000 })"); until(an, T + "S.msg.includes('ONLY AUTO')", 4000); an.wait_for_timeout(120); check('ONLY AUTO' in an.evaluate(T + 'S.msg') and says(an) == 'AUTO', 'a phone without presets is told of', (an.evaluate(T + 'S.msg'), says(an))); an.context.close()
    ip = phone(WB_SAFARI); check(ip.inner_text(W) == 'AUTO WHITE BALANCE' and ip.locator('.adj').count() == 1 and 'white balance' not in ip.inner_text('#adjNone'), 'an iPhone gets a key to hold it', (ip.inner_text(W), ip.inner_text('#adjNone'))); wb = lambda: ip.evaluate("document.getElementById('cam').srcObject.getVideoTracks()[0].getSettings().whiteBalanceMode")
    auto(ip); ip.wait_for_timeout(250); check(wb() == 'manual' and ip.get_attribute(W + '.key', 'aria-pressed') == 'false', 'which holds it', wb()); auto(ip); ip.wait_for_timeout(250); check(wb() == 'continuous', 'and lets go', wb()); ip.screenshot(path='shots/white-safari.png'); check(not ip.errs, 'no errors there', ip.errs); ip.context.close()
    b.close()
done()
