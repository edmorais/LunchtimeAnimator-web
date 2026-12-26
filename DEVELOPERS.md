# Lunchtime Animator: developer notes

How the app is built, tested and published. For how to use it, see
[README.md](README.md). For what may come next, see [ROADMAP.md](ROADMAP.md).

It is a rewrite of LunchBox, a LÖVE program for Windows. It keeps LunchBox's
actions, shortcuts and file names, and takes its look from Tenori-Loop.

It is plain JavaScript in ES modules, with no framework and no bundler.
`build.py` copies the source to `dist/`, checks it, and adds what an installable
app needs.

## Files

    src/            the app, see below
    vendor/         Mediabunny, which writes the MP4 files; loaded at the first MP4 export
    fonts/          Saira Semi Condensed, and the two display fonts drawn by lcd.py
    pwa-src/        sw.js (service worker), icon.py and render.py, and what they drew
    test/           the tests
    build.py        makes dist/, which is not committed
    package.json    the version number, and nothing to install
    .github/workflows/pages.yml     tests, builds and publishes

| In `src/` | |
| --- | --- |
| `main.js` | Starts everything, in order |
| `state.js` | `set`: the settings, kept in the browser. `S`: what the app is doing now |
| `actions.js` | `action(id, arg)`: everything the app can do |
| `input.js`, `remote.js` | Keyboard and gamepad; the key a remote sends |
| `ui.js` | Connects the page to the actions, redraws it, chooses the layout |
| `take.js` | The list of frames, editing, undo |
| `player.js`, `shutter.js` | Which frame to play when; self-timer and time-lapse |
| `frames.js`, `store.js` | The pictures: in memory, and in IndexedDB |
| `camera.js`, `adjust.js` | The camera, crop and test card; exposure, focus and the rest |
| `monitor.js` | The live picture, onion skin, guides and text |
| `export-window.js`, `exporter.js` | The export window; making the files |
| `plan.js`, `zip.js`, `yuv.js` | Names, sizes and bitrates; ZIP files; colours for video |
| `help.js` | The help window: ABOUT, and the shortcuts where there is a keyboard |
| `install.js` | INSTALL, UPDATE, and starting the service worker |
| `dialogs.js`, `awake.js` | Windows that ask; keeping the screen on |

`take`, `player`, `shutter`, `plan`, `zip` and `yuv` make no browser calls, so Node
can test them.

## How it works

**One way in.** Every key, button, remote and gamepad ends in `action(id)`. A new
control needs a `data-act`, `data-key` or `data-toggle` attribute in `index.html`
(they are listed in `ui.js`), or a line in `KEYS` in `input.js`, which also fills
the help window.

**Is there a keyboard?** A browser doesn't say. A computer is taken to have one. On a
phone or tablet, the first letter typed sets `S.keyboard`; the key of a remote doesn't
count.

**The take is a list of picture ids.** A picture held for two frames is in the list
twice. An edit makes a new list, and undo goes back to an earlier one. A picture is
deleted only when neither the take nor any undo step names it.

**Memory.** Only some frames are decoded at a time. `picture(id)` never waits: it
gives the thumbnail until the full picture is ready. Playback asks for the next
frames in advance.

**Saving.** The list and its new pictures are written in one transaction, so a saved
take never names a missing picture. A Web Lock lets only one window work on it.

**White balance on phones.** Chrome on Android offers a range of temperatures, but
sets the nearest of seven presets. `adjust.js` knows it by that range. Three things
differ there: the temperature is asked for without the "manual" mode, which is a lock;
AUTO needs a new start of the camera, because the last preset stays; and on AUTO the
temperature isn't told. Safari can hold white balance but not set it, so it gets one key.
A camera that has just started is still finding its colours, so a lock that was kept is
sent 2.5 seconds later.

**Exposure on phones.** Without automatic exposure, Chrome on Android sets no ISO unless
it is told one, and the picture is black. It doesn't say which ISO the camera was using.
So `meter()` measures the picture before AUTO goes off, tries an ISO, and corrects it
until the picture is as bright as before. It changes only what the user didn't set. A
camera that stays black goes back to AUTO, and the display says so. The exposure time
ends at half a second there: with more, the live picture stands still.

**Layouts.** `layout()` in `ui.js` picks one of four and sets `data-layout`: `port`,
`land`, `desk`, and `side` for a phone held sideways.

**Colour means something.** The accent is the mode's: red LIVE, amber REVIEW, green
PLAY. The mode is always written as well.

**Four looks.** `data-shade="light"` and `data-contrast="more"` on `<html>` make them.
Light is a list of colours near the top of `app.css`; high contrast is at the end. A
colour written into a rule is wrong in one of the looks, unless it is over the picture.
`theme()` in `state.js` chooses, and the script in `index.html` does the same before the
first paint.

## Export

- `zip.js` stores pictures without compressing them again. A picture that already
  has the chosen format goes out exactly as it was saved.
- An export to a folder always makes a new folder. Frames left from a longer take
  would end up in the film.
- For MP4, `yuv.js` converts the colours to BT.709 itself. Firefox converts with
  BT.601 but writes BT.709 in the file, so its films had the wrong colours.
- If the encoder fails, smaller sizes and the software encoder are tried. The number
  of frames is counted, because some phones drop frames without a word.
- The bitrate is a target. Firefox and Edge need a second or two of film before they
  follow it, and no setting changes that.

## Installing, offline and updates

**Identity.** The manifest's `id` is `/lunchtime-animator`. Storage and caches have
the prefix `lunchtime-animator`. Never change either: people would get a second app,
or lose their take. Eduardo's apps share the address `edmorais.github.io`, so these
names must also be unlike those of the others.

**INSTALL** uses Chrome's and Edge's `beforeinstallprompt` event. Safari has no such
event, so there the key explains the steps. The newer `navigator.install()` is not
used, because only one browser engine has it and it may still change.

**Offline.** `pwa-src/sw.js` keeps every file the app uses. `build.py` gives it the
list, with a SHA-256 for each file. If one doesn't match, for example because the
site is halfway through an update, the whole new version is refused and tried again
later.

**A new version waits** until no work is at risk. It takes over when the app is next
opened, or when the user presses UPDATE. It can't take over by itself, because the
open page may still need to load the MP4 library of its own version.

**Addresses carry the version**, as in `main.js?v=99e3141c`. Without that, Safari
reloads the page after an update but goes on using the old scripts it has in memory.

**The version of the service worker** comes from the contents of the files. Any
change to a file reaches every user, and a build with no changes reaches nobody.
That is why the icons and pictures are committed and not drawn again on GitHub.

## Building and testing

    python -m venv .venv                                            # once
    .venv/Scripts/python -m pip install -r requirements.txt         # once
    .venv/Scripts/python -m playwright install                      # once
    .venv/Scripts/python build.py
    .venv/Scripts/python test/run.py                                # everything, about two minutes
    .venv/Scripts/python -m http.server 8123 -d dist                # try it on localhost

On macOS and Linux it is `.venv/bin/python`. The camera works on `localhost` and
over HTTPS, and nowhere else.

| Test | What it checks |
| --- | --- |
| `*.test.js` | The modules that need no browser |
| `shoot.py` | Camera, capture, saving, onion skin |
| `ui.py` | Every control by click and by key |
| `play.py` | Playback, long takes, dragging frames |
| `gear.py` | Self-timer, time-lapse, remotes, gamepads, camera adjustments |
| `white.py` | White balance the way Chrome on Android and Safari do it |
| `expose.py` | Exposure by hand the way Chrome on Android does it |
| `export.py` | ZIP, folder and MP4, opened again with other programs' code |
| `pwa.py` | Installing, no network, new versions |
| `look.py` | Every size in all four looks: contrast, key sizes, nothing cut off. Saves pictures in `shots/` |

The browser tests take `chromium`, `firefox` or `webkit`. After a change to the look,
open the pictures in `shots/`: the checks don't see everything.

GitHub's machine is slow. `SLOW=300` before a test adds 300 ms to every step and shows
what may fail there. Wait for a change with `until()`, not for a fixed time.

Two things the browsers do that caused faults here:

- They tell the page late that a `<dialog>` has closed. Act on the press, or look at
  `dialog.open`; don't rely on when `close` arrives.
- Playwright's WebKit on Linux encodes H.264 but reads its own video back as black.
  In `export.py`, Chromium judges the films of every browser.

## Publishing

Every push to `main` runs the tests on GitHub, builds, and publishes to
<https://edmorais.github.io/LunchtimeAnimator-web/>. If a test fails, the site stays as
it was.

For a new version, change `version` in `package.json` and the number in `README.md`.

If the icon or the look has changed, draw the icons and the install pictures again and
commit them:

    .venv/Scripts/python build.py
    .venv/Scripts/python pwa-src/render.py
    .venv/Scripts/python build.py

The app needs only files, so any HTTPS server will do. Upload the contents of `dist/`
to a folder of its own. Don't let the server keep `sw.js` for long, or change the
files on the way: the service worker would refuse them.

To update Mediabunny, see [vendor/README.md](vendor/README.md).
