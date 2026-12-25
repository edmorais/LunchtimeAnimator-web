// When to take a picture without a hand on the key: the self-timer and the
// time-lapse. Both follow the clock.
//
// Pure: no browser calls, so it runs in Node (test/shutter.test.js).
const EARLY = 3;                     // ms: a redraw a hair before the moment counts as on time

export class Countdown {
  end = 0;
  start(now, seconds) { this.end = now + seconds * 1000; }
  stop() { this.end = 0; }
  get on() { return this.end > 0; }
  left(now) { return this.on ? Math.max(1, Math.ceil((this.end - now - EARLY) / 1000)) : 0; }     // whole seconds to show
  done(now) { if (!this.on || now < this.end - EARLY) return false; this.end = 0; return true; }
}

export class Lapse {
  last = null;                       // when the interval began; null while it waits
  begin(now) { this.last = now; }
  wait() { this.last = null; }
  left(now, every) { return this.last === null ? every : Math.max(0, this.last + every - now); }
  // is it time? Late ones are dropped, not caught up, and the beat stays regular
  due(now, every) {
    if (this.last === null) { this.last = now; return false; }
    const n = Math.floor((now - this.last + EARLY) / every);
    if (n < 1) return false;
    this.last += n * every;
    return true;
  }
}
