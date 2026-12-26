# Lunchtime Animator (web)

A stop-motion studio as an installable web app, in plain JavaScript with no
framework or bundler. `DEVELOPERS.md` says how each part works, `README.md` is the
user guide, and `ROADMAP.md` says what comes next.

## Commands

    python -m venv .venv                                       # once
    .venv/Scripts/python -m pip install -r requirements.txt    # once
    .venv/Scripts/python -m playwright install                 # once
    .venv/Scripts/python build.py                              # src/ → dist/; the tests use dist/
    .venv/Scripts/python test/run.py                           # every test, about two minutes
    .venv/Scripts/python test/ui.py webkit                     # one test in one browser
    .venv/Scripts/python test/look.py phone                    # pictures in shots/, to look at

On macOS and Linux it is `.venv/bin/python`. `SLOW=300` before a test acts like
GitHub's slower machine.

## Rules

- **A push to `main` publishes the site.** Push only when the user says so.
- Edit `src/`, `pwa-src/`, `test/` and `build.py`. `dist/` is generated and not
  committed.
- Never change the manifest `id` (`/lunchtime-animator`) or the storage and cache
  prefix `lunchtime-animator`. People would get a second app or lose their take.
- Never change what is saved in a way that older takes can't be opened. The take has
  a version number in `take.js`.
- Every input ends in `action(id)` in `actions.js`. Don't do the work in the control.
- Keep `take`, `player`, `shutter`, `plan`, `zip` and `yuv` free of browser calls. Node
  tests them.
- ESC never deletes anything, and no work is lost without a question or an UNDO.
- Shared state is `S`, settings are `set` with their limits in `SPEC` (`state.js`). A
  fader's `min` and `max` in `index.html` must match them.
- Browsers tell late that a `<dialog>` has closed. Use the press or `dialog.open`,
  never the timing of the `close` event.
- `vendor/` is other people's code, unchanged.
- Don't run `pwa-src/render.py` unless the icon or the look changed. New images give
  every user an update to fetch.
- A change to what the user sees needs a look at the pictures in `shots/`, in all four
  looks and on a phone size, not only passing tests.
- When a feature changes, update `README.md` and `DEVELOPERS.md`. The version number
  is in `package.json` and `README.md`.
