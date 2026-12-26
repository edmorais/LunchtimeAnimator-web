"""Installing, working with no network, and new versions.   python test/pwa.py [chromium|firefox|webkit]"""
import base64, functools, hashlib, json, pathlib, re, shutil, sys, tempfile, threading
from PIL import Image
from playwright.sync_api import sync_playwright
from common import SLOW, ROOT, READY, OFFER, Quiet, Server, check, done, open_page, until
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
T = 'window.__lunchtime.'
DIST = ROOT / 'dist'; tmp = pathlib.Path(tempfile.mkdtemp())

# a copy of the site that can go down, and get a new version
class Site(Quiet):
    down = False
    def handle_one_request(self):
        if Site.down: self.close_connection = True; return
        try: super().handle_one_request()
        except ConnectionError: self.close_connection = True      # the page went away
live = tmp / 'app'; shutil.copytree(DIST, live)
s = Server(('127.0.0.1', 0), functools.partial(Site, directory=str(tmp))); threading.Thread(target=s.serve_forever, daemon=True).start()
url = 'http://localhost:%d/app/' % s.server_port
def release(n, whole=True):
    """version n: main.js says so in __v. Not whole: the worker lists the new files, but the site still has the old ones"""
    sw = (live / 'sw.js').read_text(encoding='utf-8'); code = re.search(r'main\.js\?v=(\w+)', (live / 'index.html').read_text(encoding='utf-8')).group(1)
    for f in [*live.glob('*.js'), *live.glob('*.html')]:
        if f.name == 'sw.js': continue
        old = f.read_bytes(); new = old.replace(b'?v=' + code.encode(), b'?v=v%d' % n)
        if f.name == 'main.js': new = b'window.__v = %d;\n' % n + re.sub(rb'^window.__v = \d+;\n', b'', new)
        sha = lambda b: base64.b64encode(hashlib.sha256(b).digest()).decode(); assert sha(old) in sw; sw = sw.replace(sha(old), sha(new))
        if whole: f.write_bytes(new)
    (live / 'sw.js').write_text(re.sub(r"VERSION = '[^']*'", "VERSION = 'v%d'" % n, sw), encoding='utf-8', newline='\n')

# ---------------------------------------------------------------- what the build made
m = json.loads((DIST / 'manifest.webmanifest').read_text(encoding='utf-8')); package = json.loads((ROOT / 'package.json').read_text())
check(m['id'] == '/lunchtime-animator' and m['start_url'] == m['scope'] == './', 'the app keeps its identity', m['id'])
check(all(i['sizes'] == ('any' if i['src'].endswith('.svg') else '%dx%d' % Image.open(DIST / i['src']).size) for i in m['icons'] + m['screenshots']), 'icons and pictures have the sizes the manifest gives')
kept = re.findall(r'^  "([^"]+)",$', (DIST / 'sw.js').read_text(encoding='utf-8'), re.M)
need = {p.relative_to(DIST).as_posix() for p in DIST.rglob('*') if p.suffix in ('.js', '.css', '.woff', '.woff2')} - {'sw.js'} | {'./'}
check(need <= set(kept), 'every file the app uses is kept for offline use', need - set(kept)); check('lunchtime-animator-' in (DIST / 'sw.js').read_text(encoding='utf-8'), 'its cache has a name of its own')

with sync_playwright() as p:
    b = getattr(p, engine).launch(slow_mo=SLOW)
    pg = open_page(b, url, 'desk-1440x900', offline=True)
    S = lambda k: pg.evaluate(T + 'S.' + k)
    take = lambda: pg.evaluate(T + 'S.take.order')
    caches = lambda: pg.evaluate("(async () => (await caches.keys()).sort())()")
    def again(): pg.reload(); pg.wait_for_function(READY)
    check('Lunchtime Animator ' + package['version'] == pg.text_content('#h-about'), 'the page says its version', pg.text_content('#h-about'))
    until(pg, 'navigator.serviceWorker.controller', 20000); check(pg.evaluate('!!navigator.serviceWorker.controller'), 'the first visit already has the app on the device')
    for i in (1, 2, 3): pg.click('[data-act=CAPTURE]'); until(pg, T + "S.save === '' && " + T + 'S.take.size === %d' % i)
    was = take()

    # ------------------------------------------------------------ no network
    Site.down = True; again(); check(take() == was, 'with no network it opens, and the take is there', take())
    check(pg.evaluate("(() => ['\"Saira Semi Condensed\"', '\"Tenori LCD\"', '\"Tenori Seg\"'].every((f) => document.fonts.check('600 12px ' + f)))()"), 'with its fonts')
    pg.click('[data-act=CAPTURE]'); until(pg, T + "S.save === '' && " + T + 'S.take.size === 4'); until(pg, T + 'S.mp4 !== null', 20000)
    pg.click('[data-key="fmt"] [data-v="%s"]' % ('mp4' if S('mp4') else 'jpg'))
    with pg.expect_download(timeout=60000) as d: pg.click('[data-act="EXPORT"] >> visible=true')
    check(d.value.suggested_filename == ('take_001.mp4' if S('mp4') else 'take_001.zip'), 'and it exports, even the first time', d.value.suggested_filename); pg.click('#exStop')
    lost = [e for e in pg.errs if 'sw.js' not in e and 'ServiceWorker' not in e]; check(not lost, 'nothing it needs is missing', lost); pg.errs.clear(); Site.down = False

    # ------------------------------------------------------------ a new version, while the app is open
    again(); pg.wait_for_timeout(300); check(not S('update') and not pg.is_visible('#btUpdate'), 'no UPDATE key without a new version')
    again(); was = take(); release(2); pg.evaluate('(async () => { await (await navigator.serviceWorker.getRegistration()).update(); })()'); until(pg, T + 'S.update', 20000)
    check(pg.is_visible('#btUpdate') and 'PRESS UPDATE' in S('msg') and pg.evaluate('window.__v') is None, 'a new version waits, and says so', S('msg')); check(not pg.is_visible('#btInstall'), 'UPDATE takes the place of INSTALL')
    pg.evaluate(T + 'S.lapsing = true'); pg.click('#btUpdate'); check('TIME-LAPSE' in S('msg') and pg.evaluate('window.__v') is None, 'but not in the middle of a time-lapse', S('msg')); pg.evaluate(T + 'S.lapsing = false')
    pg.click('#btUpdate'); until(pg, 'window.__v === 2 && ' + READY, 20000); check(pg.evaluate('window.__v') == 2 and take() == was, 'UPDATE changes to it, and the take stays', (pg.evaluate('window.__v'), take()))
    check(caches() == ['lunchtime-animator-v2'], 'the old version is gone from the device', caches())

    # ------------------------------------------------------------ and between two visits
    release(3); pg.evaluate('(async () => { await (await navigator.serviceWorker.getRegistration()).update(); })()'); until(pg, T + 'S.update', 20000); pg.close()
    pg = b.contexts[-1].new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e))); pg.goto(url); until(pg, 'window.__v === 3 && ' + READY, 20000)
    check(pg.evaluate('window.__v') == 3 and take() == was and not S('update'), 'opened again, it has the new version at once', (pg.evaluate('window.__v'), take()))

    # ------------------------------------------------------------ a site caught halfway through an update
    release(4, whole=False); pg.evaluate("(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); const w = r.installing; if (w) await new Promise((ok) => { w.addEventListener('statechange', () => ok()); setTimeout(ok, 5000); }); })()"); pg.wait_for_timeout(300)
    check(not S('update') and caches()[0] == 'lunchtime-animator-v3', 'half a version is refused, and the good one stays', caches()); again(); check(pg.evaluate('window.__v') == 3 and take() == was, 'and still opens', (pg.evaluate('window.__v'), take()))
    check(not pg.errs, 'no errors on the page', pg.errs); pg.context.close()

    # ------------------------------------------------------------ INSTALL
    pg = open_page(b, url, 'phone-390x844', user_agent='Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/161.0 Mobile Safari/537.36')
    check(not pg.is_visible('#btInstall'), 'no INSTALL key where the browser offers nothing'); check(pg.evaluate(OFFER) and pg.is_visible('#btInstall'), 'INSTALL comes when it does, in place of the browser’s own bar')
    pg.evaluate("window.__answer = 'dismissed'"); pg.evaluate(OFFER); pg.click('#btInstall'); until(pg, T + "S.msg === 'NOT INSTALLED'"); check(pg.evaluate('__offer') == 'asked' and not pg.is_visible('#btInstall'), 'refused: the key goes, until the browser offers again', S('msg'))
    pg.evaluate("window.__answer = 'accepted'"); pg.evaluate(OFFER); pg.click('#btInstall'); pg.evaluate("dispatchEvent(new Event('appinstalled'))"); until(pg, T + "S.msg.startsWith('INSTALLED')"); check('INSTALLED' in S('msg') and not pg.is_visible('#btInstall'), 'accepted: it says so', S('msg'))
    pg.evaluate(OFFER); check(not pg.is_visible('#btInstall'), 'and the key does not come back'); pg.context.close()
    for name, ua, view, words in (('an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1', 'phone-390x844', 'Add to Home Screen'), ('a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15', 'laptop-1280x720', 'Add to Dock')):
        pg = open_page(b, url, view, user_agent=ua); pg.click('#btInstall'); check(words in pg.inner_text('#instHow') and 'export it first' in pg.inner_text('#install'), 'on %s it explains how' % name, pg.inner_text('#instHow')); pg.click('#install button'); check(not pg.is_visible('#install') and not pg.errs, 'and closes', pg.errs)
        pg.context.close()
        pg = open_page(b, url, view, user_agent=ua, init="Object.defineProperty(navigator, 'standalone', { value: true })"); check(not pg.is_visible('#btInstall'), 'and has no key once installed'); pg.context.close()
    if engine == 'chromium':
        pg = open_page(b, url, 'desk-1440x900', offline=True); until(pg, 'navigator.serviceWorker.controller', 20000); c = pg.context.new_cdp_session(pg); r = c.send('Page.getAppManifest'); bad = [e['errorId'] for e in c.send('Page.getInstallabilityErrors')['installabilityErrors'] if e['errorId'] != 'in-incognito']
        check(not r['errors'] and not bad, 'Chromium finds the app fit to install', (r['errors'], bad)); pg.context.close()
    b.close()
s.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
done()
