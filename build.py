"""Builds the site into dist/, ready for any static host.

Run:  python build.py

dist/ is generated and not committed: .github/workflows/pages.yml builds it
again on GitHub and publishes it. Needs only Python's standard library.

The version number is in package.json. The icons and the pictures for the
install window are drawn by pwa-src/render.py and committed.
"""
import base64, hashlib, json, pathlib, re, shutil

D = pathlib.Path(__file__).resolve().parent
SRC, OUT, FONTS, VENDOR, PWA = D / 'src', D / 'dist', D / 'fonts', D / 'vendor', D / 'pwa-src'
NAME = 'Lunchtime Animator'

def read(path): return path.read_text(encoding='utf-8')
def write(path, text): path.write_text(text, encoding='utf-8', newline='\n')

def manifest(about):
    icon = lambda f, size, why, kind='image/png': {'src': 'icons/' + f, 'sizes': size, 'type': kind, 'purpose': why}
    return {
        # Never change the id: to a browser another id is another app. It counts
        # from the site's root, which other apps share, so it has a name in it.
        'id': '/lunchtime-animator', 'name': NAME, 'short_name': 'Lunchtime', 'description': about, 'lang': 'en', 'dir': 'ltr',
        'start_url': './', 'scope': './', 'display': 'standalone', 'orientation': 'any',
        'background_color': '#0a0c0f', 'theme_color': '#171a20', 'categories': ['photo', 'entertainment', 'education'],
        'launch_handler': {'client_mode': ['focus-existing', 'auto']},      # opening it again brings back the window already open
        'icons': [icon('icon-192.png', '192x192', 'any'), icon('icon-512.png', '512x512', 'any'), icon('icon.svg', 'any', 'any', 'image/svg+xml'),
                  icon('icon-maskable-192.png', '192x192', 'maskable'), icon('icon-maskable-512.png', '512x512', 'maskable')],
        'screenshots': [
            {'src': 'screenshots/wide.webp', 'sizes': '1440x900', 'type': 'image/webp', 'form_factor': 'wide', 'label': 'Shooting with the onion skin, with every control page open'},
            {'src': 'screenshots/narrow.webp', 'sizes': '780x1688', 'type': 'image/webp', 'form_factor': 'narrow', 'label': 'Shooting on a phone'}],
    }

def build():
    if OUT.exists(): shutil.rmtree(OUT)
    shutil.copytree(SRC, OUT)
    (OUT / 'fonts').mkdir()
    for f in FONTS.iterdir():
        if f.suffix in ('.woff', '.woff2') or f.name.endswith('OFL.txt'): shutil.copy(f, OUT / 'fonts' / f.name)

    shutil.copytree(VENDOR, OUT / 'vendor')      # loaded only by the export that needs it

    for sub in ('icons', 'screenshots'): shutil.copytree(PWA / sub, OUT / sub)

    # Every module loads early and at once, and a wrong name stops the build
    modules = sorted(OUT.glob('*.js'))
    # Scripts and styles carry the version in their address. Without it, Safari
    # reloads a page into the scripts it still has in memory, the old ones.
    code = hashlib.sha256(b''.join(p.read_bytes() for p in modules + [OUT / 'app.css', OUT / 'vendor' / 'mediabunny.js'])).hexdigest()[:8]
    for m in modules:
        def dated(found):
            assert (OUT / found[2]).exists(), '%s imports %s, which is not there' % (m.name, found[2])
            return '%s./%s?v=%s%s' % (found[1], found[2], code, found[3])
        write(m, re.sub(r"""((?:from |import\()['"])\./([^'"]+)(['"])""", dated, read(m)))
    for name in re.findall(r'url\((fonts/[^)]+)\)', read(OUT / 'app.css')):
        assert (OUT / name).exists(), 'app.css needs %s' % name
    page = read(OUT / 'index.html')
    assert page.count('<!--HEAD-->') == 1
    assert page.count('<!--VERSION-->') == 1
    version = json.loads(read(D / 'package.json'))['version']
    write(OUT / 'index.html', page.replace('<!--VERSION-->', version).replace('<!--HEAD-->', '\n'.join('<link rel="modulepreload" href="%s?v=%s">' % (m.name, code) for m in modules))
          .replace('href="app.css"', 'href="app.css?v=%s"' % code).replace('src="main.js"', 'src="main.js?v=%s"' % code))
    ids = re.findall(r'\bid="([^"]+)"', page); twice = {i for i in ids if ids.count(i) > 1}
    assert not twice, 'index.html uses an id twice: %s' % twice
    about = re.search(r'<meta name="description" content="([^"]+)"', page).group(1)
    write(OUT / 'manifest.webmanifest', json.dumps(manifest(about), indent=2, ensure_ascii=False) + '\n')
    for name in re.findall(r'(?:href|src)="(?!https:)([^"#]+)"', page) + [i['src'] for k in ('icons', 'screenshots') for i in manifest(about)[k]]:
        assert (OUT / name).exists(), 'missing: %s' % name

    # The service worker keeps every file the app uses. Its version is made from
    # their contents, so any change reaches the users and nothing else does.
    keep = [f for f in sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob('*') if p.is_file())
            if not f.startswith('screenshots/') and not f.endswith(('.txt', '.md'))]
    sha = lambda f: base64.b64encode(hashlib.sha256((OUT / f).read_bytes()).digest()).decode()
    listed = json.dumps([['./' if f == 'index.html' else f, sha(f)] for f in keep], indent=1); worker = read(PWA / 'sw.js')
    build_id = hashlib.sha256((worker + listed).encode()).hexdigest()[:12]
    write(OUT / 'sw.js', worker.replace('__VERSION__', build_id).replace('__FILES__', listed))
    (OUT / '.nojekyll').touch()
    files = [p for p in OUT.rglob('*') if p.is_file()]
    print('built dist/: version %s (%s), %d files, %d KB' % (version, build_id, len(files), sum(p.stat().st_size for p in files) // 1024))

if __name__ == '__main__': build()
