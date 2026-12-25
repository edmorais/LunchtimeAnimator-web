import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, Player } from '../src/player.js';

const run = (n, count, loop, ping) => Array.from({ length: count }, (_, k) => at(k, n, loop, ping));
test('straight through, then over', () => assert.deepEqual(run(3, 5), [0, 1, 2, null, null]));
test('loop starts again', () => assert.deepEqual(run(3, 7, true), [0, 1, 2, 0, 1, 2, 0]));
test('ping-pong shows each end once at a turn, and does not stop', () => assert.deepEqual(run(4, 10, false, true), [0, 1, 2, 3, 2, 1, 0, 1, 2, 3]));
test('ping-pong with one or two frames', () => { assert.deepEqual(run(1, 3, false, true), [0, 0, 0]); assert.deepEqual(run(2, 4, false, true), [0, 1, 0, 1]); });

// the frames seen by a screen redrawn every `every` ms, from the first redraw on
function watch(p, every, until, how = () => [12, false, false]) {
  const seen = [];
  for (let t = 0; t < until; t += every) { const f = p.step(5000 + t, ...how(t)); if (f === null) { seen.push([null, t]); break; } if (seen.at(-1)?.[0] !== f) seen.push([f, t]); }
  return seen;
}
test('at 12 fps on a 60 Hz screen every frame lasts exactly five redraws, the last one too', () => {
  const s = watch(new Player(2, 6), 1000 / 60, 9999);
  assert.deepEqual(s.map((x) => x[0]), [2, 3, 4, 5, 6, null]);
  for (let i = 1; i < s.length; i++) assert.equal(Math.round((s[i][1] - s[i - 1][1]) * 60 / 1000), 5);
});
test('a slow screen skips frames and keeps the time', () => {
  const s = watch(new Player(0, 47), 130, 9999, () => [24, false, false]);
  assert.ok(Math.abs(s.at(-1)[1] - 2000) <= 130, 'over after ' + s.at(-1)[1]);
});
test('a new speed carries on from the frame on screen', () => {
  const s = watch(new Player(0, 99), 10, 2000, (t) => [t < 1000 ? 8 : 24, false, false]).filter((x) => x[1] >= 900).map((x) => x[0]);
  assert.deepEqual(s, Array.from({ length: s.length }, (_, i) => s[0] + i));
});
test('switching ping-pong off on the way back goes forward from there', () => {
  const s = watch(new Player(0, 9), 10, 4000, (t) => [10, false, t < 1250]).map((x) => x[0]), turn = s.lastIndexOf(9, 12);
  assert.deepEqual(s.slice(turn, turn + 4), [9, 8, 7, 6]); assert.deepEqual(s.slice(turn + 4), [7, 8, 9, null]);
});
test('after the page was away it carries on where it was', () => {
  const p = new Player(0, 99); p.step(0, 12); assert.equal(p.step(1000, 12), 12); assert.equal(p.step(61000, 12), 12); assert.equal(p.step(61100, 12), 13);
});
test('the frames to read ahead are the ones that come', () => {
  const p = new Player(5, 8); assert.deepEqual(p.next(9, false, false, 0, 12), [5, 6, 7, 8]); assert.deepEqual(p.next(5, false, true, 0, 12), [5, 6, 7, 8, 7, 6]);
});
