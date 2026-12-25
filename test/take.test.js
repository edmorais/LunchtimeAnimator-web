// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Take, timecode } from '../src/take.js';

const make = (...ids) => { const t = new Take(); for (const i of ids) t.insert(i); return t; };

test('capture adds at the end and moves the playhead there', () => {
  const t = make('a', 'b');
  t.insert('c', 2);
  assert.deepEqual(t.order, ['a', 'b', 'c', 'c']); assert.equal(t.head, 3);
});
test('insert after a frame', () => {
  const t = make('a', 'b'); t.insert('x', 2, 1);
  assert.deepEqual(t.order, ['a', 'x', 'x', 'b']); assert.equal(t.head, 2);
});
test('remove keeps the playhead inside the take', () => {
  const t = make('a', 'b');
  assert.ok(t.remove(1)); assert.equal(t.head, 0);
  assert.ok(t.remove(0)); assert.equal(t.head, -1); assert.ok(t.empty);
  assert.equal(t.remove(0), false);
});
test('duplicate and move', () => {
  const t = make('a', 'b', 'c');
  t.duplicate(0); assert.deepEqual(t.order, ['a', 'a', 'b', 'c']); assert.equal(t.head, 1);
  t.move(3, 0); assert.deepEqual(t.order, ['c', 'a', 'a', 'b']); assert.equal(t.head, 0);
  assert.equal(t.move(0, -1), false, 'already first');
  assert.equal(t.past.length, 5, 'a move that changes nothing is not an undo step');
});
test('undo and redo retrace every step', () => {
  const t = make('a', 'b', 'c'); t.remove(1); t.move(0, 1); t.duplicate(0);
  const end = [...t.order], n = t.past.length;
  for (let i = 0; i < n; i++) assert.ok(t.undo());
  assert.ok(t.empty); assert.equal(t.undo(), false);
  for (let i = 0; i < n; i++) assert.ok(t.redo());
  assert.deepEqual(t.order, end); assert.equal(t.redo(), false);
});
test('a new edit drops the redo steps', () => {
  const t = make('a', 'b'); t.undo(); t.insert('c');
  assert.deepEqual(t.order, ['a', 'c']); assert.equal(t.redo(), false);
});
test('new take can be undone, with its number', () => {
  const t = make('a'); t.startNew();
  assert.ok(t.empty); assert.equal(t.number, 2);
  t.undo(); assert.deepEqual(t.order, ['a']); assert.equal(t.number, 1);
});
test('live() names every image undo or redo could bring back', () => {
  const t = make('a', 'b'); t.remove(0); t.undo(); t.remove(1);
  assert.deepEqual([...t.live()].sort(), ['a', 'b']);
});
test('saved and loaded', () => {
  const t = make('a', 'b'); t.seek(0);
  const u = new Take(JSON.parse(JSON.stringify(t)));
  assert.deepEqual([u.order, u.head, u.number], [['a', 'b'], 0, 1]);
  assert.throws(() => new Take({ v: 99, number: 1, order: [], head: -1 }), /newer version/);
});
test('timecode', () => { assert.equal(timecode(12 * 61 + 5, 12), '01:01:05'); });
