"""Playback, and dragging frames to another place.   python test/play.py [chromium|firefox|webkit]"""
import sys
from playwright.sync_api import sync_playwright
from common import SLOW, serve, check, done, open_page, until, READY
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
url = serve()
T = 'window.__lunchtime.'
FILL = "async (n) => { for (let i = 0; i < n; i++) { window.__lunchtime.action('CAPTURE'); await new Promise((r) => setTimeout(r, 15)); } window.__lunchtime.S.msgUntil = 0; }"
# notes every frame that reaches the screen, when, and whether it was the full picture; ends when playback does,
# when it goes back to an earlier frame (`back`), or after `ms`. `gap` is the longest wait between two redraws: no frame can be timed better than that
WATCH = """async ({ act, ms, back }) => { const { ready } = await import(__module('frames.js')), L = window.__lunchtime, out = []; L.action(act); const t0 = performance.now(); let was = null, draws = 0, full = 0, gap = 0, prev = 0;
  while (performance.now() - t0 < ms) { const now = await new Promise(requestAnimationFrame); if (prev) gap = Math.max(gap, now - prev); prev = now; if (L.S.mode !== 'play') { out.push([null, now]); break; } const h = L.S.take.head; draws++; full += ready(L.S.take.id(h)); if (h !== was) { out.push([h, now]); if (back && was !== null && h < was) break; was = h; } }
  return { seen: out.map((x) => x[0]), time: out.map((x) => Math.round(x[1] - out[0][1])), full: full / draws, gap: Math.round(gap) }; }"""
with sync_playwright() as p:
    b = getattr(p, engine).launch(slow_mo=SLOW)
    pg = open_page(b, url, 'desk-1440x900')
    S = lambda k: pg.evaluate(T + 'S.' + k)
    order = lambda: S('take.order'); head = lambda: S('take.head'); mode = lambda: S('mode')
    act = lambda a: pg.click('[data-act="%s"] >> visible=true' % a)
    put = lambda **kw: [pg.evaluate("([k, v]) => window.__lunchtime.setSetting(k, v)", [k, v]) for k, v in kw.items()]
    watch = lambda a, ms=6000, back=False: pg.evaluate(WATCH, {'act': a, 'ms': ms, 'back': back})
    ontime = lambda r, ms: abs(r['time'][-1] - ms) < 100 + 2 * r['gap']

    act('PLAY'); check(mode() == 'live' and S('msg') == 'NOTHING TO PLAY', 'an empty take has nothing to play')
    pg.evaluate(FILL, 24); n = len(order())
    r = watch('PLAY'); rising = [x for x in r['seen'] if x is not None]
    check(rising == sorted(rising) and rising[0] == 0 and r['seen'][-1] is None and len(rising) >= (20 if engine == 'chromium' else 3), 'PLAY runs through the take once', r['seen'])     # a loaded machine skips some
    check(ontime(r, 2000), '24 frames at 12 fps take 2 seconds', (r['time'][-1], r['gap']))
    check(mode() == 'live' and head() == n - 1, 'and AUTO LIVE goes back to the live picture')
    # a screen so slow that it misses the end: playback still ends on the last frame
    slow = pg.evaluate("async () => { const L = window.__lunchtime, a = await import(__module('actions.js')), n = L.S.take.size; L.setSetting('autolive', false); L.action('PLAY'); const t = performance.now(); a.tick(t + 500); a.tick(t + 1400); a.tick(t + 2300); a.tick(t + 3200); return [L.S.mode, L.S.take.head, n]; }")
    check(slow[0] == 'review' and slow[1] == slow[2] - 1, 'a screen that misses the end still stops on the last frame', slow)
    put(autolive=False, fps=24, last=8); r = watch('PLAYLAST'); check(r['seen'][0] == n - 8 and ontime(r, 333), 'LAST plays the last frames', r)
    check(mode() == 'review' and head() == n - 1, 'without AUTO LIVE it stays on the last frame')
    put(loop=True); r = watch('PLAYLAST', 6000, True); check(len(r['seen']) > 2 and None not in r['seen'] and r['seen'][-1] < r['seen'][-2], 'LOOP starts again', r['seen'])
    check(pg.locator('#playLabel').inner_text() == 'STOP' and pg.locator('#device').get_attribute('data-mode') == 'play', 'meanwhile the PLAY key says STOP')
    act('PLAY'); check(mode() == 'review', 'and stops'); put(loop=False, ping=True); r = watch('PLAYLAST', 6000, True); s = r['seen']
    check(any(b < a for a, b in zip(s, s[1:])) and None not in s, 'PING-PONG comes back', s)
    before = order(); pg.keyboard.press('Backspace'); check(mode() == 'review' and order() == before and 'STOPPED ON FRAME' in S('msg'), 'DELETE while playing only stops', S('msg'))
    h = head(); pg.keyboard.press('Backspace'); check(order() == before[:h] + before[h + 1:], 'pressed again it deletes that frame'); pg.keyboard.press('z')
    put(ping=False, loop=True, autolive=True, fps=12); pg.keyboard.press('p'); check(mode() == 'play', 'P plays'); pg.keyboard.press('ArrowRight'); check(mode() == 'review', 'an arrow stops and steps'); pg.keyboard.press('p'); pg.click('#screen'); check(mode() == 'live' and len(order()) == n, 'a click on the picture stops, and captures nothing')
    pg.keyboard.press('p'); pg.keyboard.press('Space'); check(mode() == 'live' and len(order()) == n + 1, 'CAPTURE while playing goes live and captures'); pg.keyboard.press('z')
    put(loop=False, insert='head'); pg.click('.fr >> nth=2'); at = head(); act('LIVE'); watch('PLAYLAST', 3000); check(head() == at and mode() == 'live', 'playing does not move the place where new frames go', (at, head())); put(insert='end')

    # drag with a mouse
    pg.keyboard.press('Home'); pg.wait_for_timeout(60); o = order(); cell = lambda i, q=pg: q.evaluate("(i) => { const r = [...document.querySelectorAll('.fr')].find((e) => e.getAttribute('aria-label') === 'Frame ' + (i + 1)).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; }", i)
    a, z = cell(0), cell(3)
    pg.mouse.move(a[0], a[1]); pg.mouse.down(); pg.mouse.move(a[0] + 30, a[1], steps=3); pg.mouse.move(z[0] + 25, z[1], steps=6); pg.wait_for_timeout(60)
    check(pg.locator('.ghost').count() == 1 and pg.locator('.mark').count() == 1, 'a dragged frame follows the pointer, and a mark shows its place'); pg.screenshot(path='shots/%s-drag.png' % engine)
    pg.mouse.up(); check(order() == o[1:4] + o[:1] + o[4:] and head() == 3, 'dropped after frame 4, it is there', (order()[:5], head())); check(pg.locator('.ghost, .mark, .lifted').count() == 0, 'and nothing is left behind')
    act('UNDO'); check(order() == o, 'UNDO puts it back')
    a = cell(1); pg.mouse.move(a[0], a[1]); pg.mouse.down(); pg.mouse.move(a[0] + 200, a[1], steps=4); pg.keyboard.press('Escape'); pg.mouse.up(); check(order() == o, 'Esc cancels a drag')
    pg.wait_for_timeout(50); pg.click('.fr >> nth=1'); check(head() == 1 and order() == o, 'a plain click still only goes to the frame')
    box = pg.locator('#strip').bounding_box(); a = cell(0); pg.mouse.move(a[0], a[1]); pg.mouse.down(); pg.mouse.move(box['x'] + box['width'] - 4, a[1], steps=5)
    until(pg, "document.getElementById('strip').scrollLeft > document.getElementById('strip').scrollWidth - document.getElementById('strip').clientWidth - 3"); pg.mouse.up(); check(order() == o[1:] + o[:1], 'held at the end, the strip scrolls and the frame can go last', order().index(o[0])); act('UNDO')
    check(not pg.errs, 'no errors on the page', pg.errs)

    if engine == 'chromium':
        # a finger: a short press lifts, a move scrolls
        ph = open_page(b, url, 'phone-390x844'); ph.evaluate(FILL, 8); ph.keyboard.press('Home'); ph.wait_for_timeout(80); cdp = ph.context.new_cdp_session(ph)
        touch = lambda t, x=None, y=None: cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [] if x is None else [{'x': x, 'y': y}]})
        po = lambda: ph.evaluate(T + 'S.take.order'); o = po(); a, z = cell(0, ph), cell(2, ph)
        touch('touchStart', *a[:2]); ph.wait_for_timeout(480); check(ph.locator('.ghost').count() == 1, 'a short press lifts the frame')
        for k in range(1, 9): touch('touchMove', a[0] + (z[0] + 20 - a[0]) * k / 8, a[1]); ph.wait_for_timeout(16)
        ph.screenshot(path='shots/phone-drag.png'); touch('touchEnd'); ph.wait_for_timeout(80); check(po() == o[1:3] + o[:1] + o[3:], 'and it can be dragged with a finger', po()); ph.keyboard.press('z')
        ph.keyboard.press('Home'); ph.wait_for_timeout(80); a = cell(2, ph); touch('touchStart', *a[:2])
        for k in range(1, 9): touch('touchMove', a[0] - 20 * k, a[1]); ph.wait_for_timeout(16)
        touch('touchEnd'); ph.wait_for_timeout(300); check(po() == o and ph.evaluate("document.getElementById('strip').scrollLeft") > 60 and ph.locator('.ghost').count() == 0, 'a finger that moves at once scrolls', ph.evaluate("document.getElementById('strip').scrollLeft")); check(not ph.errs, 'no errors on the phone', ph.errs)
        # a long take of large pictures, all from the device: is each decoded in time?
        big = open_page(b, url, 'laptop-1280x720'); big.evaluate("""async () => { const f = await import(__module('frames.js')), L = window.__lunchtime; for (let i = 0; i < 72; i++) { const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const x = c.getContext('2d');
          for (let k = 0; k < 260; k++) { x.fillStyle = `hsl(${k * 37 + i * 9} 60% ${30 + k % 40}%)`; x.fillRect((k * 173 + i * 11) % 1920, (k * 97) % 1080, 260, 160); } L.S.take.insert(f.add(c, false)); await new Promise((r) => setTimeout(r, 5)); } L.setSetting('fps', 24); L.action('LIVE'); }"""); big.wait_for_function(T + "S.save === ''", timeout=30000)
        big.reload(); big.wait_for_function(READY); r = big.evaluate(WATCH, {'act': 'PLAY', 'ms': 9000}); print('   1080p at 24 fps from the device: %.0f%% of redraws had the full picture, %d of 72 frames shown, %d ms' % (100 * r['full'], len(r['seen']) - 1, r['time'][-1]))
        check(abs(r['time'][-1] - 3000) < 500, 'a long take of 1080p pictures plays at its speed', r['time'][-1])
    b.close()
done()
