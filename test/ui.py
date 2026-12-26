"""Uses the page the way a person would, by click and by key.   python test/ui.py [chromium|firefox|webkit]"""
import sys
from playwright.sync_api import sync_playwright
from common import SLOW, serve, check, done, open_page, until, READY, LATE_CLOSE
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
url = serve()
T = 'window.__lunchtime.'
with sync_playwright() as p:
    b = getattr(p, engine).launch(slow_mo=SLOW)
    pg = open_page(b, url, 'desk-1440x900')
    order = lambda: pg.evaluate(T + 'S.take.order')
    head = lambda: pg.evaluate(T + 'S.take.head')
    mode = lambda: pg.evaluate(T + 'S.mode')
    act = lambda a: pg.click('[data-act="%s"]' % a)
    setting = lambda k: pg.evaluate(T + 'set.' + k)

    act('CAPTURE'); check(len(order()) == 1 and mode() == 'live', 'the CAPTURE key adds a frame and stays live')
    pg.keyboard.press('Space'); check(len(order()) == 2, 'Space captures once, even with a key focused', order())
    pg.click('#screen'); check(len(order()) == 3, 'a click on the picture captures')
    pg.keyboard.press('2'); pg.keyboard.press('Space'); o = order()
    check(len(o) == 5 and o[3] == o[4], 'on twos, one picture fills two frames', o)
    check(pg.locator('.fr').count() == 5 and pg.locator('.fr.held').count() == 1, 'the filmstrip shows them and marks the hold')
    pg.keyboard.press('1')

    pg.keyboard.press('ArrowLeft'); check(head() == 3 and mode() == 'review', 'the left arrow steps back into REVIEW')
    act('STEPB'); check(head() == 2, 'the BACK key steps once per click', head())
    pg.click('.fr >> nth=0'); check(head() == 0 and pg.locator('.fr').first.get_attribute('aria-current') == 'true', 'a click on the filmstrip goes to that frame')
    pg.keyboard.press('End'); check(head() == 4, 'End goes to the last frame')
    pg.click('#screen'); check(mode() == 'live' and len(order()) == 5, 'in REVIEW a click on the picture goes live and captures nothing')

    pg.click('.fr >> nth=1'); before = order(); pg.keyboard.press('Shift+ArrowRight')
    check(order() == [before[0], before[2], before[1]] + before[3:], 'Shift+right moves the frame later')
    act('UNDO'); check(order() == before, 'UNDO puts it back')
    act('REDO'); check(order() != before, 'REDO moves it again'); pg.keyboard.press('Control+z'); check(order() == before, 'Ctrl+Z undoes too')
    pg.keyboard.press('d'); check(len(order()) == 6 and head() == 2, 'D duplicates the frame'); pg.keyboard.press('z')
    pg.click('.fr >> nth=1'); pg.keyboard.press('Backspace'); check(order() == before[:1] + before[2:], 'Backspace deletes this frame'); pg.keyboard.press('z')

    pg.click('[data-key="insert"] [data-v="head"]'); pg.click('.fr >> nth=0'); pg.keyboard.press('Space'); o = order()
    check(len(o) == 6 and o[0] == before[0] and o[2:] == before[1:] and head() == 1, 'AFTER THIS ONE inserts at the playhead', o)
    pg.keyboard.press('Space'); o = order(); check(len(o) == 7 and head() == 2 and o[3:] == before[1:], 'and the next capture follows it')
    pg.click('[data-key="insert"] [data-v="end"]')

    pg.keyboard.down('Tab'); check(pg.evaluate(T + 'S.flip'), 'Tab held shows the last frame'); pg.keyboard.up('Tab'); check(not pg.evaluate(T + 'S.flip'), 'and lets go')
    pg.click('[data-key="onion"] [data-v="diff"]'); check(setting('onion') == 'diff', 'DIFF is chosen')
    pg.focus('input[data-key="mix"]'); m = setting('mix'); h = head(); pg.keyboard.press('ArrowRight')
    check(setting('mix') == m + 1 and head() == h, 'on a fader, an arrow moves the fader and not the frame', (setting('mix'), head()))
    box = pg.locator('#jog').bounding_box(); pg.keyboard.press('Home'); pg.click('.fr >> nth=0')
    pg.mouse.move(box['x'] + 40, box['y'] + 15); pg.mouse.down(); pg.mouse.move(box['x'] + 76, box['y'] + 15, steps=4); pg.mouse.up()
    check(head() == 3, 'the jog moves three frames in 36 px', head())
    act('HELP'); check(pg.is_visible('#help-about') and 'By Eduardo Morais & Claude AI' in pg.inner_text('#help-about') and not pg.is_visible('#helpKeys'), 'HELP opens ABOUT', pg.inner_text('#help-about')[:80])
    pg.click('#ht-keys'); check(pg.is_visible('#helpKeys') and not pg.is_visible('#h-about') and pg.get_attribute('#ht-keys', 'aria-selected') == 'true', 'and has the shortcuts on another page'); pg.keyboard.press('ArrowLeft'); check(pg.is_visible('#h-about'), 'an arrow changes page too'); pg.click('#help form button'); check(not pg.is_visible('#help'), 'CLOSE closes it')
    pg.keyboard.press('h'); check(pg.is_visible('#helpKeys') and pg.evaluate('document.activeElement.id') == 'ht-keys', 'H opens the shortcuts', pg.evaluate('document.activeElement.id')); n = len(order())
    pg.keyboard.press('g'); check(not setting('guides'), 'shortcuts rest while a window is open')
    pg.keyboard.press('Escape'); check(not pg.locator('#help').is_visible() and len(order()) == n, 'Esc closes it and nothing is lost')
    check(pg.locator('#rdFrame').inner_text() == '004' and pg.locator('#rdTotal').inner_text() == '/%d' % n, 'the display counts the frames')

    # mirror saves what the monitor shows
    px = "(m) => { const L = window.__lunchtime; L.setSetting('mirror', m); L.action('CAPTURE'); const c = document.querySelector('.fr.on canvas'); return [...c.getContext('2d').getImageData(4, 10, 1, 1).data].slice(0, 3); }"
    a, z = pg.evaluate(px, False), pg.evaluate(px, True)
    check(a[0] > 150 and a[1] > 150 and z[2] > 150 and z[0] < 60, 'MIRROR saves the frame as it is seen', (a, z))

    look = lambda: pg.evaluate("(({ shade, contrast }) => (shade || 'dark') + (contrast === 'more' ? 'hc' : ''))(document.documentElement.dataset)"); bar = lambda: pg.evaluate("[document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.documentElement).colorScheme]")
    seen = [look()]
    for _ in range(4): act('THEME'); seen.append(look())
    check(seen == ['dark', 'light', 'darkhc', 'lighthc', 'dark'] and setting('theme') == 'auto', 'the UI key goes through all four looks, and round again', (seen, setting('theme'))); act('THEME'); check(bar() == ['#e9ecf1', 'light'] and 'LIGHT' in pg.evaluate(T + 'S.msg'), "the system's bar and lists follow, and the display says which", (bar(), pg.evaluate(T + 'S.msg'))); act('THEME'); act('THEME')
    pg.wait_for_function(T + "S.save === ''"); pg.reload(); pg.wait_for_function(READY); check(look() == 'lighthc' and setting('onion') == 'diff', 'settings survive a reload')
    pg.evaluate("localStorage.setItem('lunchtime-animator:settings', '{\"fps\":999,\"mix\":\"x\",\"nope\":1,\"theme\":\"pink\",\"contrast\":\"on\"}')")
    pg.wait_for_function(T + "S.save === ''"); pg.reload(); pg.wait_for_function(READY); check(setting('fps') == 12 and setting('mix') == 45, 'damaged settings fall back to the defaults')
    pg.emulate_media(contrast='more', color_scheme='dark'); until(pg, "document.documentElement.dataset.contrast === 'more'"); check(look() == 'darkhc', 'until a look is chosen, high contrast follows the system', look()); pg.emulate_media(contrast='more', color_scheme='light'); until(pg, "document.documentElement.dataset.shade === 'light'"); check(look() == 'lighthc', 'and then light or dark too', look())
    act('THEME'); check(look() == 'dark' and setting('theme') == 'dark', 'the key overrides the system', (look(), setting('theme'))); pg.emulate_media(contrast='no-preference', color_scheme='light'); act('THEME'); act('THEME'); act('THEME'); act('THEME'); check(look() == 'dark' and setting('theme') == 'auto', 'dark is where it starts, also in a light system', (look(), setting('theme')))
    pg.evaluate("localStorage.setItem('lunchtime-animator:settings', '{\"contrast\":\"on\"}')"); pg.wait_for_function(T + "S.save === ''"); pg.reload(wait_until='commit'); pg.wait_for_function(READY); check(look() == 'darkhc' and setting('theme') == 'darkhc', 'high contrast chosen in an earlier version is kept', (look(), setting('theme'))); act('THEME'); act('THEME')
    # the crop saves the middle of the picture: at 1:1 the left edge falls on the test card's second bar
    pg.evaluate(T + "action('NEWTAKE')"); pg.click('#askYes'); pg.click('[data-key="crop"] [data-v="1:1"]'); act('CAPTURE')
    c = pg.evaluate("() => { const c = document.querySelector('.fr.on canvas'); return [c.width, c.height, ...c.getContext('2d').getImageData(3, 10, 1, 1).data]; }")
    check(c[0] == c[1] and c[2] > 150 and c[3] > 150 and c[4] < 60, 'a 1:1 crop saves the middle of the picture', c); pg.click('[data-key="crop"] [data-v="full"]')
    until(pg, "document.getElementById('osdBL').textContent.includes('1:1')"); check('1:1' in pg.locator('#osdBL').inner_text(), 'without the crop, the take says which one it needs', pg.locator('#osdBL').inner_text()); was = setting('osd'); pg.evaluate(T + "action('SET', { k: 'osd', v: false })"); pg.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))'); check(pg.is_visible('#osdBL') and pg.inner_text('#osdTL') == '', 'also with TEXT off, but nothing else', pg.inner_text('#osd')); pg.evaluate("(v) => __lunchtime.action('SET', { k: 'osd', v })", was); act('UNDO'); act('UNDO')

    # what is done right after a window closes counts, even if the browser tells late that it has closed
    lt = open_page(b, url, 'laptop-1280x720', init=LATE_CLOSE); size = lambda: lt.evaluate(T + 'S.take.size'); lt.keyboard.press('Space'); lt.keyboard.press('n')
    r = lt.evaluate("async () => { const S = window.__lunchtime.S; document.getElementById('askYes').click(); await null; await null; window.__lunchtime.action('CAPTURE'); const now = S.take.size; await new Promise((r) => setTimeout(r, 900)); return [now, S.take.size, S.take.number]; }"); check(r == [1, 1, 2], 'a frame captured right after NEW TAKE is in the new take', r)
    lt.keyboard.press('n'); lt.click('#askNo'); lt.keyboard.press('n'); lt.wait_for_timeout(900); check(lt.is_visible('#ask'), 'asked again at once, the window waits for an answer'); lt.keyboard.press('Escape'); lt.wait_for_timeout(700); check(size() == 1 and lt.evaluate(T + 'S.take.number') == 2, 'Esc keeps the take')
    lt.click('#tab-shoot'); lt.click('[data-act=REMOTE]'); r = lt.evaluate("() => { document.getElementById('remote').close(); dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true })); return [window.__lunchtime.S.take.size, window.__lunchtime.set.remote]; }"); check(r == [2, ''], 'Space right after the remote window captures', r); check(not lt.errs, 'no errors there', lt.errs); lt.context.close()

    # a phone held sideways
    sd = open_page(b, url, 'phone-land-844x390'); vis = lambda q: sd.locator(q).is_visible()
    check(sd.evaluate("document.getElementById('device').dataset.layout") == 'side' and vis('[data-act=CAPTURE]') and not vis('#panels'), 'a sideways phone opens on the CAPTURE page')
    touch = sd.evaluate("matchMedia('(hover: none) and (pointer: coarse)').matches"); check(touch or engine != 'chromium', 'the pretend phone counts as a touch device')
    sd.click('#btHelp'); check(vis('#h-about') and vis('#helpTabs') != touch, 'HELP is there too, with no shortcuts where there may be no keyboard', (touch, vis('#helpTabs'))); sd.click('#help form button')
    sd.evaluate(T + "setSetting('remote', 'b')"); sd.keyboard.press('b'); check(sd.evaluate(T + 'S.take.size') == 1 and not sd.evaluate(T + 'S.keyboard'), 'a remote is not taken for a keyboard'); sd.keyboard.press('z'); sd.evaluate(T + "setSetting('remote', '')")
    check(sd.evaluate(T + 'S.keyboard'), 'a letter typed shows that there is one'); sd.click('#btHelp'); sd.click('#ht-keys'); check(vis('#helpKeys'), 'and the shortcuts come'); sd.click('#help form button'); sd.keyboard.press('h'); check(vis('#helpKeys'), 'H opens them'); sd.keyboard.press('h'); check(not vis('#help'), 'and closes them')
    sd.click('[data-act=CAPTURE]'); sd.click('#tab-shoot'); check(vis('#p-shoot') and not vis('[data-act=CAPTURE]'), 'another tab takes the place of the keys')
    sd.click('#screen'); check(sd.evaluate(T + 'S.take.size') == 2, 'where a tap on the picture still captures')
    sd.focus('#tab-shoot'); sd.keyboard.press('ArrowUp'); check(vis('[data-act=CAPTURE]'), 'the arrows move along the upright tabs')
    sd.set_viewport_size({'width': 390, 'height': 844}); until(sd, "document.getElementById('device').dataset.layout === 'port'"); check(vis('[data-act=CAPTURE]') and vis('#p-shoot') and not vis('#tab-capture'), 'held upright, the keys and the pages are both there'); check(not sd.errs, 'no errors on the phone', sd.errs); sd.context.close()
    pg.evaluate("for (let i = 0; i < 600; i++) window.__lunchtime.S.take.insert(1)"); pg.keyboard.press('End')
    check(pg.locator('.fr').count() < 40, 'a long take keeps the page light (%d of 600 frames drawn)' % pg.locator('.fr').count())
    check(not pg.errs, 'no errors on the page', pg.errs)
    b.close()
done()
