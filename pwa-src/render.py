"""Draws the icons, and photographs the app for the browser's install window.

Run:  python build.py; python pwa-src/render.py; python build.py

The results are committed: drawing them again on another machine would change a
few invisible pixels, and with them the version every user has to fetch.
"""
import io, pathlib, sys
from PIL import Image
from playwright.sync_api import sync_playwright
D = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(D), str(D.parent / 'test')]
import icon
from common import serve, open_page, until
ICONS, SHOTS = D / 'icons', D / 'screenshots'
PNG = [('any', 'icon-192.png', 192), ('any', 'icon-512.png', 512), ('any', 'favicon-32.png', 32),
       ('maskable', 'icon-maskable-192.png', 192), ('maskable', 'icon-maskable-512.png', 512), ('maskable', 'apple-touch-icon.png', 180)]     # iOS rounds the corners itself

# A camera that films a clay ball on a table. __pose(0..1) moves the ball, as a hand would.
CAMERA = """(() => { const W = 1280, H = 720, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H; let at = 0;
  const g = (a, b, y0, y1) => { const l = x.createLinearGradient(0, y0, 0, y1); l.addColorStop(0, a); l.addColorStop(1, b); return l; };
  const block = (X, Y, w, h, a, b) => { x.fillStyle = 'rgba(40,20,10,.28)'; x.beginPath(); x.ellipse(X + w / 2 + 14, Y + h, w * .62, 15, 0, 0, 7); x.fill(); x.fillStyle = g(a, b, Y, Y + h); x.beginPath(); x.roundRect(X, Y, w, h, 14); x.fill(); x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.roundRect(X + 8, Y + 7, w - 16, 12, 6); x.fill(); };
  function draw() {
    x.fillStyle = g('#7fb6c9', '#cfe3dc', 0, 500); x.fillRect(0, 0, W, 500);
    x.fillStyle = '#5f9a86'; x.beginPath(); x.moveTo(0, 500); x.lineTo(0, 390); x.bezierCurveTo(260, 270, 420, 430, 690, 360); x.bezierCurveTo(930, 300, 1080, 400, 1280, 330); x.lineTo(1280, 500); x.fill();
    x.fillStyle = '#f6d98a'; x.beginPath(); x.arc(1010, 150, 62, 0, 7); x.fill();
    x.fillStyle = g('#c98f5c', '#8a5a36', 480, H); x.fillRect(0, 480, W, H); x.fillStyle = 'rgba(70,38,16,.35)'; for (const y of [548, 632]) x.fillRect(0, y, W, 3);
    block(150, 470, 190, 100, '#e8745f', '#b7463a'); block(890, 410, 210, 160, '#5b8fd0', '#36609c');
    const hop = Math.sin(at * Math.PI), X = 245 + at * 750, floor = 470 + (410 - 470) * at, Y = floor - 62 - hop * 235, q = 1 + .16 * Math.abs(Math.cos(at * Math.PI)) - .05;
    x.fillStyle = `rgba(40,20,10,${.3 - .18 * hop})`; x.beginPath(); x.ellipse(X, at < .13 ? 470 : at > .87 ? 412 : 590, 62 - 18 * hop, 11, 0, 0, 7); x.fill();
    x.save(); x.translate(X, Y); x.rotate((at - .5) * .7); x.scale(q, 1 / q); const r = x.createRadialGradient(-22, -26, 6, 0, 0, 70); r.addColorStop(0, '#ffd9a0'); r.addColorStop(.4, '#ffa63d'); r.addColorStop(1, '#c9661a'); x.fillStyle = r; x.beginPath(); x.arc(0, 0, 62, 0, 7); x.fill();
    for (const e of [-6, 30]) { x.fillStyle = '#fff'; x.beginPath(); x.arc(e, -12, 14, 0, 7); x.fill(); x.fillStyle = '#1c1410'; x.beginPath(); x.arc(e + 5, -10, 6.5, 0, 7); x.fill(); }
    x.strokeStyle = '#6b2f0c'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.arc(13, 10, 15, .3, 2.6); x.stroke(); x.restore(); }
  draw(); window.__pose = (v) => { at = v; draw(); }; setInterval(draw, 60);
  navigator.mediaDevices.getUserMedia = async () => c.captureStream(30); navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'a', label: 'WEBCAM' }];
})()"""

def icons(b):
    ICONS.mkdir(exist_ok=True)
    (ICONS / 'icon.svg').write_text(icon.svg(), encoding='utf-8', newline='\n')
    for kind, name, n in PNG:
        pg = b.new_page(viewport={'width': n, 'height': n})
        pg.set_content('<body style="margin:0">' + icon.svg(kind).replace('<svg ', '<svg width="%d" height="%d" style="display:block" ' % (n, n), 1))
        pg.screenshot(path=str(ICONS / name), omit_background=kind == 'any'); pg.close()

def shots(b, url):
    SHOTS.mkdir(exist_ok=True); T = '__lunchtime.'
    for name, view in (('wide', 'desk-1440x900'), ('narrow', 'phone-390x844')):
        pg = open_page(b, url, view, init=CAMERA)
        pg.click('#btCall'); pg.wait_for_function(T + 'S.camera')
        for i in range(12):
            pg.evaluate('(v) => __pose(v)', i / 19); pg.wait_for_timeout(200)
            pg.evaluate("(n) => { __lunchtime.action('SET', { k: 'exp', v: n }); __lunchtime.action('CAPTURE'); }", 2 if i in (0, 6) else 1)
        pg.evaluate("__pose(12.4 / 19); for (const [k, v] of [['exp', 1], ['onion', '3']]) __lunchtime.action('SET', { k, v }); __lunchtime.S.msgUntil = 0; __lunchtime.action('LIVE')")
        until(pg, T + "S.save === ''"); pg.wait_for_timeout(400)
        Image.open(io.BytesIO(pg.screenshot())).convert('RGB').save(SHOTS / (name + '.webp'), quality=86, method=6); pg.context.close()

if __name__ == '__main__':
    with sync_playwright() as p:
        b = p.chromium.launch(); icons(b)
        if (D.parent / 'dist' / 'index.html').exists(): shots(b, serve())
        b.close()
    print('drawn: icons and screenshots')
