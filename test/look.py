"""Checks every size in every look, and saves shots/ to look at.   python test/look.py [part of a size] [dark] [light] [darkhc] [lighthc]"""
import sys
from playwright.sync_api import sync_playwright
from common import serve, check, done, open_page, VIEWS, ROOT, FAKE_CAMERA, PHONE_CAMERA, OFFER
LOOKS = {'dark': 4.5, 'light': 4.5, 'darkhc': 7, 'lighthc': 7}
looks = [a for a in sys.argv[1:] if a in LOOKS] or list(LOOKS); only = [a for a in sys.argv[1:] if a not in LOOKS]
out = ROOT / 'shots'; out.mkdir(exist_ok=True)
FILL = """() => { const L = window.__lunchtime, n = performance.now(); for (let i = 0; i < 14; i++) { L.setSetting('exp', i % 5 == 2 ? 2 : 1); L.action('CAPTURE'); }
  L.setSetting('exp', 1); L.S.msgUntil = 0; L.action('LIVE'); }"""
# text contrast against the nearest solid background; of a gradient, the stop nearest to the text's colour
JS = r"""(min) => {
  const P = (s) => { const c = document.createElement('canvas').getContext('2d', {willReadFrequently: true}); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0,0,1,1); return [...c.getImageData(0,0,1,1).data]; };
  const lum = (c) => { const f = c.slice(0,3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126*f[0] + .7152*f[1] + .0722*f[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const over = (t, b) => t.slice(0,3).map((v, i) => v * t[3] / 255 + b[i] * (1 - t[3] / 255));
  function back(el, ink) { const layers = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e);
      const g = s.backgroundImage.match(/rgba?\([^)]+\)|color\([^)]+\)/g); if (g && s.backgroundImage.includes('gradient')) { const c = g.map(P).filter(c => c[3] > 250).sort((a, b) => ratio(ink, a) - ratio(ink, b))[0]; if (c) { layers.push(c); break; } }
      const c = P(s.backgroundColor); if (c[3]) layers.push(c); if (c[3] === 255) break; }
    return layers.reverse().reduce((b, l) => over(l, b), [0,0,0]); }
  const low = [], small = [], tiny = [], cut = [];
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 1;
  const w = document.createTreeWalker(document.getElementById('device'), NodeFilter.SHOW_TEXT);
  for (let n; n = w.nextNode();) { const e = n.parentElement; if (!n.data.trim() || !seen(e) || e.closest('option, [data-ann]:not(.on)')) continue;
    const s = getComputedStyle(e), r = ratio(P(s.color), back(e, P(s.color))), px = parseFloat(s.fontSize);
    if (r < min) low.push(`${n.data.trim()} ${r.toFixed(1)}`); if (px < 9.5) tiny.push(`${n.data.trim()} ${px}px`);
    const k = e.closest('.key, .tab'); if (k) { const range = document.createRange(); range.selectNodeContents(n); const a = range.getBoundingClientRect(), b = k.getBoundingClientRect(); if (a.left < b.left + 1 || a.right > b.right - 1 || a.top < b.top || a.bottom > b.bottom) cut.push(n.data.trim()); } }
  const need = matchMedia('(pointer: coarse)').matches ? 34 : 24;
  for (const e of document.querySelectorAll('.key, .tab, input, select')) if (seen(e)) { const r = (e.closest('.lcd') || e).getBoundingClientRect(); if (r.height < need || r.width < 40) small.push(`${e.textContent.trim().slice(0, 12) || e.dataset.key} ${Math.round(r.width)}x${Math.round(r.height)}`); }
  // the tiny keys take taps outside their edge, and must not touch the name; text is some pixels wider on Linux
  const side = document.getElementById('device').dataset.layout === 'side', nm = (side ? document.querySelector('.display') : document.querySelector('.brand span')).getBoundingClientRect();
  if (nm.right > document.querySelector('.corner').getBoundingClientRect().left - 14) cut.push('the name meets the corner keys');
  for (const k of document.querySelectorAll('.tiny')) if (seen(k)) { const r = k.getBoundingClientRect(); if ([[r.x + r.width / 2, r.bottom + 5], [r.x - 4, r.y + 5], [r.right + 4, r.y + 5], [r.x + 4, r.top - 3]].some(([x, y]) => document.elementFromPoint(x, y) !== k)) small.push(k.id + ' tap area'); }
  const dv = document.getElementById('device'), foot = [...document.querySelectorAll('.panels, .transport')].filter(seen).reduce((n, e) => Math.max(n, e.getBoundingClientRect().bottom), 0), spill = foot - (dv.getBoundingClientRect().bottom - parseFloat(getComputedStyle(dv).paddingBottom));
  if (spill > 3) cut.push(`the panels leave the case by ${Math.round(spill)} px`);
  const d = document.documentElement, pn = document.getElementById('panels'), m = document.getElementById('screen').getBoundingClientRect();
  return { low: [...new Set(low)], small: [...new Set(small)], tiny: [...new Set(tiny)], cut: [...new Set(cut)], sideways: d.scrollWidth > d.clientWidth || pn.scrollWidth > pn.clientWidth, page: d.scrollHeight - innerHeight, panel: pn.scrollHeight - pn.clientHeight,
    layout: document.getElementById('device').dataset.layout, picture: `${Math.round(m.width)}x${Math.round(m.height)}` }; }"""
url = serve()
with sync_playwright() as p:
    b = p.chromium.launch(args=FAKE_CAMERA)
    for view in VIEWS:
        if only and not any(o in view for o in only): continue
        pg = open_page(b, url, view, permissions=['camera'], init=PHONE_CAMERA); pg.evaluate(FILL); pg.evaluate(OFFER)     # with INSTALL in the corner, there is the least room
        for look in looks:
            least = LOOKS[look]
            pg.evaluate("(v) => window.__lunchtime.action('SET', { k: 'theme', v })", look)
            kind = pg.evaluate("document.getElementById('device').dataset.layout")
            bad = {k: [] for k in ('low', 'small', 'tiny', 'cut')}; side = False; info = {}
            tabs = (['shoot'] if kind == 'desk' else ['capture'] * (kind == 'side') + ['shoot', 'play', 'edit', 'camera', 'export']) + ['adjust']
            for tab in tabs:
                if tab == 'adjust': pg.evaluate("window.__lunchtime.action('CAMERA')"); pg.wait_for_function("window.__lunchtime.S.camera"); pg.wait_for_timeout(350); pg.evaluate("window.__lunchtime.action('ADJUST')"); pg.wait_for_function("document.querySelectorAll('.adj').length === 7")
                else: pg.evaluate("(v) => window.__lunchtime.action('TAB', v)", tab)
                pg.evaluate("async () => { for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); await Promise.allSettled(document.getAnimations().map((a) => a.finished)); }")     # colours fade in
                r = pg.evaluate(JS, least); side |= r['sideways']; info[tab] = r['panel'] if tab != 'capture' else 0
                for k in bad: bad[k] += [x for x in r[k] if x not in bad[k]]
                if tab in (tabs[0], 'camera', 'export', 'adjust') or (kind == 'side' and tab == 'shoot'): pg.screenshot(path=str(out / ('%s-%s%s.png' % (view, look, '' if tab == tabs[0] else '-' + tab))))
            pg.evaluate("window.__lunchtime.action('CAMERA')"); pg.evaluate("window.__lunchtime.action('REMOTE')"); d = pg.evaluate("(() => { const r = document.getElementById('remote'), b = r.getBoundingClientRect(); return [r.scrollHeight - r.clientHeight, b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, r.scrollWidth <= r.clientWidth]; })()")
            pg.wait_for_timeout(100); pg.screenshot(path=str(out / ('%s-%s-remote.png' % (view, look)))); check(d[1] and d[2], 'the remote window fits the screen', d); pg.keyboard.press('Escape')
            for page in ('about', 'keys'):
                pg.evaluate("(v) => { __lunchtime.S.keyboard = true; __lunchtime.action('HELP', v); }", page); d = pg.evaluate("(() => { const r = document.getElementById('help'), b = r.getBoundingClientRect(); return [b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, r.scrollWidth <= r.clientWidth, r.scrollHeight - r.clientHeight]; })()")
                pg.wait_for_timeout(60); pg.screenshot(path=str(out / ('%s-%s-help-%s.png' % (view, look, page)))); check(d[0] and d[1], 'the help fits the screen', d); pg.keyboard.press('Escape')
            pg.evaluate("document.getElementById('install').showModal()"); check(pg.evaluate("(() => { const r = document.getElementById('install').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()"), 'the install window fits the screen'); pg.keyboard.press('Escape')
            pg.evaluate("(() => { for (const [k, v] of [['fmt', 'jpg'], ['dest', 'zip']]) __lunchtime.action('SET', { k, v }); __lunchtime.action('EXPORT'); })()"); pg.wait_for_function("document.getElementById('exTitle').textContent.includes('READY')")
            d = pg.evaluate("(() => { const r = document.getElementById('export'), b = r.getBoundingClientRect(); document.getElementById('exShare').hidden = false; return [b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, (() => { const d = document.getElementById('export'), b = d.getBoundingClientRect(); return [...d.querySelectorAll('.key, h2, p')].filter((k) => k.checkVisibility()).every((k) => { const r = k.getBoundingClientRect(); return r.width > 20 && r.height > 8 && r.left >= b.left + 8 && r.right <= b.right - 8 && r.bottom <= b.bottom - 8; }); })(), [...r.querySelectorAll('.key')].filter((k) => k.checkVisibility()).every((k) => k.getBoundingClientRect().height >= 34)]; })()")
            pg.screenshot(path=str(out / ('%s-%s-exported.png' % (view, look)))); check(all(d), 'the export window fits the screen', d); pg.click('#exStop'); pg.evaluate("__lunchtime.action('SET', { k: 'fmt', v: 'mp4' })")
            print('--', view, look, r['layout'], 'picture', r['picture'], 'page scrolls', r['page'], 'panels scroll', info)
            check(not bad['low'], 'text contrast is at least %s:1' % least, bad['low']); check(not bad['small'], 'keys are big enough to hit', bad['small'])
            check(not bad['tiny'], 'no text under 9.5 px', bad['tiny']); check(not bad['cut'], 'every label fits its key', bad['cut']); check(not side, 'nothing scrolls sideways')
        check(not pg.errs, 'no errors on the page', pg.errs); pg.context.close()
    b.close()
done()
