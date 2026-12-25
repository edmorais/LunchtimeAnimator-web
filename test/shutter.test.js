import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Countdown, Lapse } from '../src/shutter.js';

test('the countdown shows whole seconds and ends once, on time', () => {
  const c = new Countdown(); c.start(1000, 2);
  assert.deepEqual([1000, 1900, 2001, 2990].map((t) => c.left(t)), [2, 2, 1, 1]);
  assert.equal(c.done(2900), false); assert.equal(c.done(3000), true); assert.equal(c.done(3001), false); assert.equal(c.left(3001), 0);
});
test('stopped, it never ends', () => { const c = new Countdown(); c.start(0, 2); c.stop(); assert.equal(c.done(9999), false); assert.equal(c.on, false); });

const shots = (l, step, until, every) => { const out = []; for (let t = 0; t <= until; t += step) if (l.due(t, every)) out.push(t); return out; };
test('time-lapse: the first frame comes after one interval, and the beat does not drift', () => {
  const s = shots(new Lapse(), 1000 / 60, 60010, 500);
  assert.equal(s.length, 120); s.forEach((t, i) => assert.ok(Math.abs(t - 500 * (i + 1)) < 17, `${i}: ${t}`));
});
test('a slow device drops frames, it does not catch up in a burst', () => {
  const l = new Lapse(); l.due(0, 1000); assert.equal(l.due(3400, 1000), true); assert.equal(l.due(3500, 1000), false); assert.equal(l.due(4000, 1000), true);
});
test('after waiting, the interval begins again', () => {
  const l = new Lapse(); l.due(0, 1000); l.wait(); assert.equal(l.left(5000, 1000), 1000); assert.equal(l.due(5000, 1000), false); assert.equal(l.due(5900, 1000), false); assert.equal(l.due(6000, 1000), true);
});
