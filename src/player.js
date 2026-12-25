// Which frame to show at which moment. It follows the clock, not the number of
// redraws, so a slow device skips a picture and keeps the speed.
//
// Pure: no browser calls, so it runs in Node (test/player.test.js).

// Step k through n frames: the frame, or null once it is over. Ping-pong shows
// the first and the last frame once at each turn, and goes on until stopped.
export function at(k, n, loop, ping) {
  if (ping && n > 1) { const p = 2 * n - 2, m = k % p; return m < n ? m : p - m; }
  if (loop || ping) return k % n;
  return k < n ? k : null;
}

const EARLY = 3;                     // ms: a redraw a hair before the moment counts as on time

export class Player {
  constructor(from, to) { this.from = from; this.n = to - from + 1; this.k = 0; this.frame = from; this.t = null; this.how = ''; }
  // the frame for this moment (ms), or null at the end
  step(now, fps, loop, ping) {
    const how = [fps, loop, ping].join(), per = 1000 / fps;
    if (this.t === null) this.t = now;
    else if (now - this.seen > 1000) this.t += now - this.seen;      // the page was away: carry on from here
    else if (how !== this.how) { this.k = this.frame - this.from; this.t = now; }    // changed on the way: from this frame on
    this.how = how; this.seen = now;
    const f = at(this.k + Math.floor((now - this.t + EARLY) / per), this.n, loop, ping);
    if (f === null) return null;
    return (this.frame = this.from + f);
  }
  // the next few frames, to be decoded in time
  next(count, loop, ping, now, fps) {
    const k = this.k + (this.t === null ? 0 : Math.floor((now - this.t + EARLY) * fps / 1000)), out = [];
    for (let i = 0; i <= count; i++) { const f = at(k + i, this.n, loop, ping); if (f === null) break; out.push(this.from + f); }
    return out;
  }
}
