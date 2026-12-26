# Lunchtime Animator

Lunchtime Animator is a stop-motion studio that runs in your browser. You point a
camera at your scene, take one frame at a time, and see your film play back at
once. When it is ready, you export it as a video or as a sequence of images.

It works on phones, tablets and computers, with or without a network. Your frames
stay on your device: nothing is uploaded.

**Open it at <https://edmorais.github.io/LunchtimeAnimator-web/>**

![Lunchtime Animator on a computer: a clay ball hops over a table, with its last three positions showing through](pwa-src/screenshots/wide.webp)

It is the web version of LunchBox, a stop-motion station for Windows. This is
version 0.9.0.

---

## Getting started

1. **Press START CAMERA** and allow the camera when the browser asks. A phone uses
   its back camera; under CAMERA you can choose another one.
2. **Fix the camera in place.** Use a tripod, a stand, or a stack of books.
3. **Press CAPTURE** to take the first frame. On a computer you can also press
   Space or click the picture.
4. **Move something a little and capture again.** The last frame shows through the
   live picture, so you can see how far you have moved it.
5. **Press PLAY** to watch the film so far. It goes back to the camera at the end.
6. **Open EXPORT and press EXPORT** when you are done.

There is no camera? Choose TEST CARD under CAMERA, SOURCE. It has a moving ball
to practise with.

---

## The screen

- **The display** at the top shows the mode, the take, the time, the current
  frame and the number of frames. The word SAVE lights up while frames are being
  saved. NOT SAVED means there is trouble.
- **The monitor** shows the camera or a frame. Its outline has the colour of the
  mode:

  | Mode | Colour | What you see |
  | --- | --- | --- |
  | **LIVE** | red | The camera |
  | **REVIEW** | amber | One frame of the take |
  | **PLAY** | green | The film |

- **The filmstrip** shows the frames. Click one to look at it.
- **The large keys** capture, undo, delete, step, play and go back to LIVE. Hold
  **FLIP** to see the last frame in place of the live picture.
- **The pages** SHOOT, PLAY, EDIT, CAMERA and EXPORT hold everything else. A large
  screen shows them all at once. On a phone held sideways, the large keys have a
  page of their own, CAPTURE.

In the top corner, **UI** goes through the four looks: dark, light, dark with high
contrast, and light with high contrast. The app begins with the dark one, or with
high contrast if your system asks for it. **HELP** (only **?** when
there is little room) says how to begin and which version you have. It also lists
the keyboard shortcuts, if there is a keyboard: on a phone or tablet, they appear
once you have typed a letter.

---

## SHOOT

- **ONION SKIN** shows earlier frames through the live picture: the last one, or
  the last three. **DIFF** shows only what is different from the last frame, which
  helps you put something back where it was. **MIX** sets how strong it is.
- **EXPOSURE** is how many frames each picture lasts. On ones, every picture is
  one frame. On twos, each picture lasts two frames, so you need half the pictures
  and the movement is a little less smooth.
- **SELF-TIMER** counts down 2, 5 or 10 seconds after you press CAPTURE.
- **TIME-LAPSE** captures by itself, every 0.5 to 60 seconds. Switch it on, choose
  the **INTERVAL**, and press CAPTURE to start. Press it again to stop. The app
  must stay open and on the screen; it asks the device not to sleep.
- **SET REMOTE KEY** lets you capture without touching the camera. See
  [Remotes and gamepads](#remotes-and-gamepads).

## PLAY

- **FRAME RATE** is 8, 12, 15 or 24 frames a second. You can change it at any
  time. The video uses the rate that is set when you export.
- **LOOP** repeats the film. **PING-PONG** plays it forwards and backwards.
- **AUTO LIVE** goes back to the camera when playback ends.
- **PLAY LAST** sets how many frames the LAST key plays, so you can check only
  the latest movement.
- **JOG** moves through the frames as you drag it. On a computer, the mouse wheel
  over the monitor does the same.

## EDIT

- **NEW FRAMES GO** at the end, or after the frame you are looking at.
- **MOVE** takes a frame earlier or later. You can also drag frames along the
  filmstrip: on a touch screen, hold one for a moment first.
- **COPY** duplicates the frame.
- **UNDO** and **REDO** go back and forward through up to 200 changes. They start
  again when you close or reload the app.

## CAMERA

- **SOURCE** chooses the camera, or the test card.
- **CROP** cuts the picture to a shape. Set it to 16:9 to shoot a wide film with
  the phone held upright.
- **PICTURE SIZE** is the height of the frames in pixels. MAX is the most the
  camera can do.
- **MIRROR** flips the picture left to right, also in the saved frames. **GUIDES**
  shows lines to frame with. **TEXT** shows or hides the information over the
  picture. Warnings always show. Guides and text are never in your frames.
- **ADJUST EXPOSURE, FOCUS…** locks the settings that a camera otherwise keeps
  changing by itself, which makes a film flicker. Set exposure, white balance and
  focus by hand before you begin. What appears depends on the camera and the
  browser: Chrome and Edge offer the most, Firefox and Safari few or none.
  When you switch AUTO off, the picture stays as bright as it was: on a phone, the ISO
  moves by itself for a second or two until it does. After that, a shorter exposure
  time is darker, and a higher ISO is brighter but has more noise.
  White balance on an Android phone has up to seven steps, from 2850 K to 7000 K. On
  an iPhone you can't choose the colour, only switch AUTO off to hold it.

All frames of a take have the same shape. If you turn the phone or change the crop
in the middle of a take, the app says what to put back.

---

## EXPORT

| Format | What you get |
| --- | --- |
| **MP4** | A video (H.264) that plays almost anywhere |
| **PNG** | One image for each frame, with no further loss of quality. Large. |
| **JPEG** | One image for each frame. Much smaller. |

**Images** come as one ZIP file. In Chrome and Edge on a computer, they can also
go straight into a folder. The images are numbered `frame_0001`, `frame_0002` and
so on, and a file named `take.txt` has the frame rate, the size, and a command that
turns them into a video with ffmpeg.

**Video** has a target bitrate: LOW, MED, HIGH, or CUSTOM from 1 to 50 Mbps. More
means a better picture and a larger file. It is a target: the encoder uses less if
it doesn't need more, and films of a second or two may not follow it. The page
shows about how large the file will be, and the real size appears at the end.

Some browsers can't make MP4 files, such as Firefox on Android. There the app
offers only images.

On a phone, use **SHARE** to send the file to Photos, Files or another app, or
**SAVE** to download it.

**FRAME QUALITY** decides how new frames are kept. HIGH is a very good JPEG.
LOSSLESS keeps every detail and takes several times the space.

**NEW TAKE** empties the filmstrip and starts the next take. Export first: the app
keeps one take at a time. Until you close or reload the app, UNDO brings the old
one back.

---

## Remotes and gamepads

Touching the camera moves it, so a remote helps.

- **Remotes that act as a keyboard, and presentation clickers:** press SET REMOTE
  KEY, then the button on the remote.
- **Gamepads** work when you press a button. A or a trigger captures, B goes to
  LIVE, X is FLIP, Y plays, and the cross steps through the frames. You can also
  choose any other button with SET REMOTE KEY.
- **Selfie remotes** mostly send Volume Up. Browsers keep that key for themselves,
  so these usually don't work.
- **Headset buttons** may work: try the key in the same window. It works until you
  close the app, and it stops music from other apps.

---

## Keyboard shortcuts

| Key | What it does |
| --- | --- |
| Space | Capture a frame |
| 1, 2, 3 | Shoot on ones, twos or threes |
| Backspace, Delete | Delete this frame |
| Z, Ctrl+Z | Undo |
| Shift+Z, Y | Redo |
| Tab (hold) | Compare with the last frame |
| ←, → | Back or forward one frame |
| Home, End | First or last frame |
| Shift+←, Shift+→ | Move this frame earlier or later |
| D | Duplicate this frame |
| P | Play the whole take, or stop |
| L | Play the last frames |
| R | Loop on or off |
| O | Onion skin: off, 1, 3, difference |
| +, − | Stronger or weaker onion skin |
| F | Change the frame rate |
| M, G | Mirror, guides |
| T | Time-lapse on or off |
| C, A | Choose the camera, adjust it |
| E, N | Export, new take |
| H | Show these shortcuts |

Esc closes a window. It never deletes anything.

---

## Install it as an app

Installed, Lunchtime Animator has its own icon and window, and the browser is less
likely to clear your take when space runs low.

- **Chrome and Edge:** press **INSTALL** in the top corner. The key appears once the
  browser is ready to install, which may take a moment.
- **iPhone and iPad:** press INSTALL for the steps. In Safari, tap Share, then *Add
  to Home Screen*.
- **Safari on a Mac:** in the File menu, choose *Add to Dock*.
- **Firefox on Android:** in the browser's menu, choose the item that installs or
  adds to the home screen.

On Apple devices the installed app has storage of its own, so it doesn't see the
take in Safari. Export that take first if you need it.

**No network?** After the first visit, the app opens and works offline, export
included.

**New versions** arrive by themselves. When one is ready while you work, **UPDATE**
appears in the top corner: press it, or simply open the app again later. Your take
stays.

---

## What is saved, and where

Each frame is saved in the browser, on this device, as soon as you capture it. If
the page closes or the battery dies, the take is there when you come back. Your
settings are kept too.

- **It is not a backup.** Clearing the browser's site data deletes the take. Export
  what you want to keep.
- **Safari** may delete the data of a site you haven't used for a week. An installed
  app is exempt.
- **A private window** forgets everything when it closes.
- **One window at a time.** If the app is open in two, the second one asks if you
  want to use it there.

---

## If something goes wrong

| Problem | Try this |
| --- | --- |
| CAMERA BLOCKED | Allow the camera for this site, with the icon beside the address, and press START CAMERA |
| ANOTHER APP IS USING THE CAMERA | Close the other app, such as a video call |
| The film flickers | Set exposure and white balance by hand with ADJUST, and keep daylight out |
| TURN THE PHONE BACK, or SET CROP TO… | The live picture has a different shape from the take. Do what it says |
| SPACE IS LOW, or NOT SAVED | Export the take, then free some space on the device |
| No MP4 | This browser can't encode video. Export images, or use Chrome, Edge or Safari |
| The time-lapse stops when the screen goes off | Keep the device plugged in, and turn off battery saving |

---

## More

[ROADMAP.md](ROADMAP.md) lists what may come next. [DEVELOPERS.md](DEVELOPERS.md)
explains how the app is built and tested.

Lunchtime Animator is by Eduardo Morais & Claude AI, under the [MIT License](LICENSE). It
includes [Mediabunny](vendor/README.md) (MPL-2.0) and the
[Saira Semi Condensed](fonts/saira-semi-condensed-OFL.txt) font (OFL).
