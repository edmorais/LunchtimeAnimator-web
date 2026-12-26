"""Export: ZIP, folder and MP4, opened again with other programs' code.   python test/export.py [chromium|firefox|webkit]"""
import base64, hashlib, io, struct, sys, zipfile
from PIL import Image
from playwright.sync_api import sync_playwright
from common import SLOW, serve, check, done, open_page, until, ROOT
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
url = serve(); out = ROOT / 'shots'; out.mkdir(exist_ok=True)
T = 'window.__lunchtime.'
# pictures the test knows: each has a colour of its own over grain, so its place in the film shows
COLOURS = [(200, 40, 40), (40, 180, 60), (50, 70, 210), (210, 190, 50), (180, 60, 190), (60, 190, 200)]
FILL = """async ([colours, w, h, lossless]) => { const F = await import(new URL('frames.js', location.href)), S = __lunchtime.S; let s = 7;
  for (const [r, g, b] of colours) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), d = new Uint32Array(im.data.buffer);
    for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = (s >> 16) % 41 - 20; d[i] = 0xff000000 | (b + n) << 16 | (g + n) << 8 | (r + n); }
    x.putImageData(im, 0, 0); S.take.insert(F.add(c, lossless)); }
  F.save(); while (S.save === 'busy') await new Promise((r) => setTimeout(r, 20)); }"""
IDB = """async () => { const db = await new Promise((ok) => { const r = indexedDB.open('lunchtime-animator'); r.onsuccess = () => ok(r.result); }), o = {}, all = (r) => new Promise((ok) => { r.onsuccess = () => ok(r.result); }), st = db.transaction('images').objectStore('images');
  const [k, v] = await Promise.all([all(st.getAllKeys()), all(st.getAll())]); for (let i = 0; i < k.length; i++) o[k[i]] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', v[i].bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''); db.close(); return __lunchtime.S.take.order.map((id) => o[id]); }"""
near = lambda a, b, by: all(abs(x - y) <= by for x, y in zip(a, b))
mean = lambda im: im.convert('RGB').resize((1, 1), Image.BOX).getpixel((0, 0))

# the mean colour of every frame, as a page sees it when it plays the film
PLAY = """async ([bytes, n, fps]) => { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], { type: 'video/mp4' })); const ev = (e) => new Promise((ok, no) => { v.addEventListener(e, ok, { once: true }); v.addEventListener('error', () => no(new Error(v.error.message)), { once: true }); setTimeout(() => no(new Error('no ' + e)), 15000); });
  await ev('loadeddata'); const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), o = []; c.width = 64; c.height = 36;
  for (let i = 0; i < n; i++) { const e = ev('seeked'); v.currentTime = (i + .5) / fps; await e; x.drawImage(v, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data, m = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) for (let j = 0; j < 3; j++) m[j] += d[k + j]; o.push(m.map((q) => q / (d.length / 4))); } return o; }"""

def boxes(b, at=0, end=None):
    end = len(b) if end is None else end; o = []
    while at + 8 <= end:
        n, kind = struct.unpack('>I4s', b[at:at + 8]); head = 8
        if n == 1: n, head = struct.unpack('>Q', b[at + 8:at + 16])[0], 16
        o.append((kind.decode('latin1'), at + head, at + n)); at += n
    return o
def mp4(b):
    """what the file itself says, read without the library that wrote it"""
    top = boxes(b); r = {'order': [k for k, _, _ in top]}
    def walk(a, z):
        for k, s, e in boxes(b, a, z):
            if k in ('trak', 'mdia', 'minf', 'stbl'): walk(s, e)
            elif k == 'stsz': r['frames'] = struct.unpack('>I', b[s + 8:s + 12])[0]
            elif k == 'mdhd': r['length'] = (lambda u, d: d / u)(*(struct.unpack('>II', b[s + 12:s + 20]) if b[s] == 0 else struct.unpack('>IQ', b[s + 20:s + 32])))
            elif k == 'stsd': r['codec'] = b[s + 12:s + 16].decode(); r['size'] = struct.unpack('>HH', b[s + 40:s + 44])
    m = next(x for x in top if x[0] == 'moov'); walk(m[1], m[2]); return r

def h264(p):
    """the first Chromium here that has H.264: Playwright's, or an installed Chrome or Edge"""
    for ch in (None, 'chrome', 'msedge'):
        try: c = p.chromium.launch(slow_mo=SLOW, channel=ch)
        except Exception: continue
        pg = open_page(c, url, 'desk-1440x900'); until(pg, T + 'S.mp4 !== null', 20000); ok = pg.evaluate(T + 'S.mp4'); pg.context.close()
        if ok: print('--', ch or 'bundled', c.version); return c
        c.close()

with sync_playwright() as p:
    b = getattr(p, engine).launch(slow_mo=SLOW)
    if engine == 'chromium':     # the test needs a Chromium that can encode H.264: this one, or an installed Chrome or Edge
        b.close(); b = h264(p)
        if not b: check(False, 'a Chromium here can encode H.264'); done()
    # the folder the "picker" gives is one of the browser's own, private to the page
    pg = open_page(b, url, 'desk-1440x900', init="window.showDirectoryPicker = async () => { if (window.__no) throw new DOMException('no', 'AbortError'); return (await navigator.storage.getDirectory()).getDirectoryHandle('films', { create: true }); };")
    S = lambda k: pg.evaluate(T + 'S.' + k)
    pick = lambda k, v: pg.click('[data-key="%s"] [data-v="%s"]' % (k, v))
    text = lambda i: pg.inner_text('#' + i)
    def export():
        with pg.expect_download(timeout=60000) as d: pg.click('[data-act="EXPORT"] >> visible=true')
        return d.value.suggested_filename, open(d.value.path(), 'rb').read()
    close = lambda: pg.click('#exStop')
    until(pg, T + 'S.mp4 !== null', 20000)

    check('empty' in text('exInfo'), 'an empty take has nothing to export', text('exInfo')); pg.click('[data-act="EXPORT"] >> visible=true'); check(not pg.is_visible('#export') and 'NOTHING' in S('msg'), 'and EXPORT says so', S('msg'))
    pg.evaluate(FILL, [COLOURS, 640, 360, False]); pg.evaluate("(() => { const t = __lunchtime.S.take; t.duplicate(2); __lunchtime.action('SET', { k: 'fps', v: '12' }); })()")     # a held frame
    want = COLOURS[:3] + COLOURS[2:]; n = len(want)

    # images as a ZIP
    pick('fmt', 'jpg'); pick('dest', 'zip'); until(pg, "document.getElementById('exInfo').textContent.includes('7 frames')"); check('640×360' in text('exInfo') and 'Mbps' not in text('exInfo'), 'the panel says what there is to export', text('exInfo'))
    name, data = export(); z = zipfile.ZipFile(io.BytesIO(data)); files = z.namelist()
    check(name == 'take_001.zip' and files == ['take_001/frame_%04d.jpg' % (i + 1) for i in range(n)] + ['take_001/take.txt'], 'the ZIP has every frame, numbered from 1, and take.txt', (name, files)); check(z.testzip() is None, 'and every checksum is right')
    check([hashlib.sha256(z.read(f)).hexdigest() for f in files[:n]] == pg.evaluate(IDB), 'JPEGs go out as they were saved, not compressed again'); check('frames: 7' in z.read(files[-1]).decode() and '-framerate 12 -i frame_%04d.jpg' in z.read(files[-1]).decode(), 'take.txt has the numbers and the ffmpeg command')
    check(text('exTitle') == 'TAKE 001 IS READY' and name in text('exText') and not S('exporting'), 'the window says what was made', text('exText')); pg.screenshot(path=str(out / ('%s-export.png' % engine)))
    with pg.expect_download() as d: pg.click('#exSave')
    check(d.value.suggested_filename == name, 'SAVE gives the file again'); close(); check(not pg.is_visible('#export'), 'CLOSE closes it')
    pick('fmt', 'png'); name, data = export(); z = zipfile.ZipFile(io.BytesIO(data)); pics = [Image.open(io.BytesIO(z.read(f))) for f in z.namelist()[:n]]; close()
    check(all(i.format == 'PNG' and i.size == (640, 360) for i in pics) and all(near(mean(i), c, 4) for i, c in zip(pics, want)), 'as PNG too, in the right order', [mean(i) for i in pics])

    # images in a folder
    LIST = "async () => { const o = {}, d = await (await navigator.storage.getDirectory()).getDirectoryHandle('films'); for await (const [n, h] of d.entries()) { o[n] = []; for await (const [f, k] of h.entries()) o[n].push([f, (await k.getFile()).size]); o[n].sort(); } return o; }"
    can = pg.evaluate("(async () => { try { await navigator.storage.getDirectory(); return 'createWritable' in FileSystemFileHandle.prototype; } catch { return false; } })()"); check(can or engine != 'chromium', 'this browser has a folder to try')     # the test's WebKit has none; Safari has no picker either
    if can:
        pick('fmt', 'jpg'); pick('dest', 'folder')
        for k in (1, 2): pg.click('[data-act="EXPORT"] >> visible=true'); until(pg, "document.getElementById('exTitle').textContent.includes('READY') && document.getElementById('export').open"); said = text('exText'); check(not pg.is_visible('#exSave'), 'nothing is left to save'); close()
        r = pg.evaluate(LIST); check(sorted(r) == ['take_001', 'take_001_2'] and 'films/take_001_2' in said, 'a second export gets its own folder', (sorted(r), said)); check(len(r['take_001']) == n + 1 and all(s > 0 for _, s in r['take_001']), 'each has every frame and take.txt', r['take_001'])
        pg.evaluate("window.__no = 1"); pg.click('[data-act="EXPORT"] >> visible=true'); pg.wait_for_timeout(200); check(not pg.is_visible('#export') and not S('exporting'), 'no folder chosen: nothing happens')
        pick('dest', 'zip')

    # video
    if S('mp4'):
        pick('fmt', 'mp4')
        for mbps in ('1', '12'):
            pick('rate', 'custom'); pg.evaluate("v => { __lunchtime.action('SET', { k: 'mbps', v }); }", mbps); until(pg, "document.getElementById('exInfo').textContent.includes('Target %s')" % mbps); check('Target ' + mbps in text('exInfo') and 'or less' in text('exInfo'), 'the panel gives the target and a size', text('exInfo'))
            name, data = export(); m = mp4(data); said = text('exText'); close()
            check(name == 'take_001.mp4' and m['codec'] in ('avc1', 'avc3') and m['size'] == (640, 360) and m['frames'] == n and abs(m['length'] - n / 12) < .01, 'the MP4 is H.264, with every frame and the right length', (name, m)); check(m['order'].index('moov') < m['order'].index('mdat'), 'its index comes first', m['order'])
        check('The target was 12 Mbps and it took' in said, 'and the real bitrate is shown', said)
        (out / ('%s.mp4' % engine)).write_bytes(data)
        near_all = lambda seen: all(near(a, c, 12) for a, c in zip(seen, want)) and len(seen) == n
        play = lambda page: [tuple(round(q) for q in a) for a in page.evaluate(PLAY, [base64.b64encode(data).decode(), n, 12])]
        # WebKit on Linux can write a film, but gives black when a page reads its video back, so there only Chromium judges it
        if engine == 'webkit':
            try: print('--    WebKit itself reads', play(pg))
            except Exception as e: print('--    WebKit itself cannot play it:', str(e)[:200])
        else: seen = play(pg); check(near_all(seen), 'played back, each frame is where it belongs', seen)
        if engine != 'chromium':
            c = h264(p); check(c, 'a Chromium here can play H.264')
            if c: other = open_page(c, url, 'desk-1440x900'); seen = play(other); check(near_all(seen), 'and in Chromium too', seen); c.close()
    else: check(not pg.is_visible('#btMp4') and pg.evaluate(T + 'set.fmt') != 'mp4' and 'can’t make MP4' in text('exInfo'), 'no MP4 where the browser cannot encode it, and it says why', text('exInfo'))
    if engine == 'chromium': check(S('mp4'), 'Chromium offers MP4')

    # cancelling, with the work held up on purpose
    pick('fmt', 'png'); pg.evaluate("(() => { const f = HTMLCanvasElement.prototype.toBlob; window.__slow = 400; HTMLCanvasElement.prototype.toBlob = function (g, ...a) { setTimeout(() => f.call(this, g, ...a), __slow); }; })()")
    pg.click('[data-act="EXPORT"] >> visible=true'); check(S('exporting') and pg.is_visible('#exBar') and text('exStop') == 'CANCEL' and not pg.is_visible('#exSave'), 'while it works there is progress, and CANCEL'); pg.screenshot(path=str(out / ('%s-exporting.png' % engine)))
    pg.keyboard.press('Escape'); check(not pg.is_visible('#export') and not S('exporting') and 'CANCELLED' in S('msg'), 'Esc cancels at once', S('msg')); pg.evaluate("__slow = 0"); pick('fmt', 'jpg'); name, data = export(); pg.wait_for_timeout(700)
    check(name == 'take_001.zip' and pg.is_visible('#export') and 'READY' in text('exTitle') and 'frame_0001.jpg' in str(zipfile.ZipFile(io.BytesIO(data)).namelist()), 'another export right after it is not disturbed', text('exText')); close()

    # trouble
    pg.evaluate("(() => { window.__crc = Blob; HTMLCanvasElement.prototype.toBlob = function (g) { g(null); }; })()"); pick('fmt', 'png'); pg.click('[data-act="EXPORT"] >> visible=true'); until(pg, "document.getElementById('exTitle').textContent.includes('STOPPED')"); check('STOPPED' in text('exTitle') and not pg.is_visible('#exSave') and not S('exporting'), 'when it fails it says so, with nothing to save', text('exText')); close()
    check(S('take.size') == n, 'the take is untouched'); check(not pg.errs, 'no errors on the page', pg.errs); pg.context.close()

    # bitrate: some encoders need a second or two of film to come near it
    lg = open_page(b, url, 'laptop-1280x720')
    if lg.evaluate("async () => { while (__lunchtime.S.mp4 === null) await new Promise((r) => setTimeout(r, 50)); return __lunchtime.S.mp4; }"):
        lg.evaluate(FILL, [COLOURS * 6, 640, 360, False]); lg.click('#tab-export'); lg.evaluate("(() => { for (const [k, v] of [['fmt', 'mp4'], ['rate', 'custom']]) __lunchtime.action('SET', { k, v }); })()"); size = {}
        for mbps in (1, 12):
            lg.evaluate("v => { __lunchtime.action('SET', { k: 'mbps', v }); }", str(mbps))
            with lg.expect_download(timeout=60000) as d: lg.click('[data-act="EXPORT"] >> visible=true')
            size[mbps] = len(open(d.value.path(), 'rb').read()); lg.click('#exStop')
        check(size[12] > 1.4 * size[1], 'more bitrate, a larger file', size)
    lg.context.close()

    # a phone: the finished file waits for a tap on SHARE
    ph = open_page(b, url, 'phone-390x844', init="(() => { window.__shared = []; Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => !!d.files }); Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { __shared.push(d.files[0].name + ' ' + d.files[0].type + ' ' + navigator.userActivation?.isActive); if (window.__deny) throw new DOMException('no', 'NotAllowedError'); } }); delete window.showDirectoryPicker; })()")
    got = []; ph.on('download', lambda d: got.append(d)); ph.evaluate(FILL, [COLOURS, 360, 640, False]); ph.click('#tab-export'); ph.click('[data-key="fmt"] [data-v="jpg"]'); check(not ph.is_visible('#fDest'), 'no FOLDER where the browser has none')
    ph.click('[data-act="EXPORT"] >> visible=true'); until(ph, "document.getElementById('exTitle').textContent.includes('READY')"); check(ph.is_visible('#exShare') and ph.is_visible('#exSave') and not got, 'on a phone, SHARE and SAVE wait for a tap'); check(ph.evaluate("(() => { const d = document.getElementById('export'), b = d.getBoundingClientRect(); return [...d.querySelectorAll('.key, h2, p')].filter((k) => k.checkVisibility()).every((k) => { const r = k.getBoundingClientRect(); return r.width > 20 && r.height > 8 && r.left >= b.left + 8 && r.right <= b.right - 8 && r.bottom <= b.bottom - 8; }); })()"), 'with the title and every key inside the window'); ph.screenshot(path=str(out / ('%s-export-phone.png' % engine)))
    ph.click('#exShare'); r = ph.evaluate('__shared'); check(len(r) == 1 and r[0].startswith('take_001.zip application/zip') and 'false' not in r[0], 'SHARE hands over the file', r); ph.evaluate('window.__deny = 1'); ph.click('#exShare'); ph.wait_for_timeout(100); check('SAVE will work' in ph.inner_text('#exText'), 'refused, it points to SAVE')
    with ph.expect_download() as d: ph.click('#exSave')
    check(d.value.suggested_filename == 'take_001.zip', 'and SAVE works'); check(not ph.errs, 'no errors on the phone', ph.errs)
    b.close()
done()
