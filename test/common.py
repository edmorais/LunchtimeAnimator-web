"""Shared by the browser tests: a local server for dist/, and check()."""
import functools, http.server, pathlib, sys, threading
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
READY = 'window.__lunchtime?.S.ready'
def open_page(browser, url, view, **kw):
    w, h, dpr, touch = VIEWS[view]
    if browser.browser_type.name != 'firefox': kw['is_mobile'] = touch
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr, has_touch=touch, **kw)
    pg = ctx.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    pg.on('console', lambda m: pg.errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url); pg.wait_for_function(READY + ' && document.fonts.status === "loaded"')
    return pg
