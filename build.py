"""Builds the site into dist/, ready for any static host.

Run:  python build.py

dist/ is generated and not committed: .github/workflows/pages.yml builds it
again on GitHub and publishes it. Needs only Python's standard library.
"""
import pathlib, re, shutil

D = pathlib.Path(__file__).resolve().parent
SRC, OUT, FONTS, VENDOR = D / 'src', D / 'dist', D / 'fonts', D / 'vendor'

def read(path): return path.read_text(encoding='utf-8')
def write(path, text): path.write_text(text, encoding='utf-8', newline='\n')

def build():
    if OUT.exists(): shutil.rmtree(OUT)
    shutil.copytree(SRC, OUT)
    (OUT / 'fonts').mkdir()
    for f in FONTS.iterdir():
        if f.suffix in ('.woff', '.woff2') or f.name.endswith('OFL.txt'): shutil.copy(f, OUT / 'fonts' / f.name)

    shutil.copytree(VENDOR, OUT / 'vendor')      # loaded only by the export that needs it

    # Every module loads early and at once, and a wrong name stops the build
    modules = sorted(OUT.glob('*.js'))
    for m in modules:
        for name in re.findall(r"""(?:from |import\()['"]\./([^'"]+)['"]""", read(m)):
            assert (OUT / name).exists(), '%s imports %s, which is not there' % (m.name, name)
    for name in re.findall(r'url\((fonts/[^)]+)\)', read(OUT / 'app.css')):
        assert (OUT / name).exists(), 'app.css needs %s' % name
    page = read(OUT / 'index.html')
    assert page.count('<!--HEAD-->') == 1
    write(OUT / 'index.html', page.replace('<!--HEAD-->', '\n'.join('<link rel="modulepreload" href="%s">' % m.name for m in modules)))
    ids = re.findall(r'\bid="([^"]+)"', page); twice = {i for i in ids if ids.count(i) > 1}
    assert not twice, 'index.html uses an id twice: %s' % twice
    (OUT / '.nojekyll').touch()
    files = [p for p in OUT.rglob('*') if p.is_file()]
    print('built dist/: %d files, %d KB' % (len(files), sum(p.stat().st_size for p in files) // 1024))

if __name__ == '__main__': build()
