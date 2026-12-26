# Roadmap

What may come after 0.9.1. Nothing here has a date.

## Before 1.0

Try these on real devices. The tests can't reach them.

- Install, work offline and update on Android and iPhone.
- Export on a phone: SHARE and SAVE, and MP4 with the phone's own encoder.
- Export into a folder in Chrome or Edge.
- The screen staying on during a long time-lapse.
- Remotes, clickers and gamepads. Remove the headset button if no phone passes it on.

## Next

### Soundtrack

- Load an audio file and see its waveform under the filmstrip.
- Play it with the film, in step with the frames, also while jogging.
- Set where it starts and how loud it is.
- Put it in the MP4.

The saved take has a version number (`Take.toJSON()`), so a soundtrack can be added
without losing older takes. The MP4 library can already write audio.

### Import images

- Bring in photos or a numbered sequence, placed at the playhead.
- Choose between fit and fill when the shape is not the take's.

Capture adds its frames through `Take.insert()` and `frames.add()`. Import can use
the same two.

## Not planned yet

- A library with more than one take
- A project file, to move a take to another device
- WebM and GIF export
