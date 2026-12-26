"""Runs every test at once and prints each result whole.   python test/run.py   (after python build.py)"""
import concurrent.futures as cf, pathlib, subprocess, sys, time
T = pathlib.Path(__file__).resolve().parent
JOBS = [['node', '--test', *map(str, sorted(T.glob('*.test.js')))]] + [[sys.executable, str(T / f), e] for f in ('shoot.py', 'ui.py', 'play.py', 'gear.py', 'export.py', 'pwa.py') for e in ('chromium', 'firefox', 'webkit')] \
     + [[sys.executable, str(T / 'white.py')], [sys.executable, str(T / 'expose.py'), 'hand'], [sys.executable, str(T / 'expose.py'), 'other']] + [[sys.executable, str(T / 'look.py'), *v, *k] for k in (['dark', 'light'], ['darkhc', 'lighthc']) for v in (['desk', 'laptop'], ['tablet', 'phone-390'], ['phone-land'], ['phone-bar', 'small'])]
def run(cmd):
    t = time.time(); r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', timeout=180)
    return ' '.join(pathlib.Path(c).name for c in cmd), r, time.time() - t
sys.stdout.reconfigure(encoding='utf-8')     # test names hold symbols a piped Windows console can't encode
bad = 0
with cf.ThreadPoolExecutor(4) as ex:
    for name, r, s in ex.map(run, JOBS):
        ok = r.returncode == 0; bad += not ok
        lines = (r.stdout + r.stderr).splitlines()
        print('%s  %s  (%.0f s)' % ('ok  ' if ok else 'FAIL', name, s))
        if not ok or '-v' in sys.argv: print('\n'.join('      ' + l for l in lines if ok or 'PASS' not in l))
print('%d of %d passed' % (len(JOBS) - bad, len(JOBS))); sys.exit(1 if bad else 0)
