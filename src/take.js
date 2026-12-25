// The take: which picture is shown at which frame, and the way back.
//
// `order` is a list of image ids. Shooting on twos puts the same id in twice,
// so a held frame costs no space. Undo keeps earlier lists, never pictures; an
// image can be deleted from storage only when live() no longer names it.
//
// Pure: no browser calls, so it runs in Node (test/take.test.js).

export const VERSION = 1;            // of the saved format, see toJSON()
const DEPTH = 200;                   // undo steps kept

export class Take {
  constructor(data) {
    this.number = 1;
    this.order = [];
    this.head = -1;                  // the frame under the playhead, 0-based; -1 when empty
    this.past = []; this.future = [];
    if (data) {
      if (data.v > VERSION) throw new Error('This take was saved by a newer version');
      this.number = data.number; this.order = data.order.slice(); this.seek(data.head);
    }
  }
  get size() { return this.order.length; }
  get empty() { return this.order.length === 0; }
  id(i) { return this.order[i]; }
  seek(i) { this.head = this.empty ? -1 : Math.max(0, Math.min(this.size - 1, i)); return this.head; }

  snapshot() { return { number: this.number, order: this.order, head: this.head }; }
  // every edit goes through here: remember the list as it was, then replace it
  edit(order, head) {
    this.past.push(this.snapshot());
    if (this.past.length > DEPTH) this.past.shift();
    this.future = [];
    this.order = order; this.seek(head);
  }
  // Puts one image in `copies` times at position `at`. Capture uses it, and so
  // can anything else that brings pictures in.
  insert(id, copies = 1, at = this.size) {
    at = Math.max(0, Math.min(this.size, at));
    this.edit([...this.order.slice(0, at), ...Array(copies).fill(id), ...this.order.slice(at)], at + copies - 1);
  }
  remove(i) {
    if (!(i >= 0 && i < this.size)) return false;
    this.edit(this.order.filter((_, k) => k !== i), i);
    return true;
  }
  duplicate(i) {
    if (!(i >= 0 && i < this.size)) return false;
    this.insert(this.order[i], 1, i + 1);
    return true;
  }
  move(from, to) {
    if (!(from >= 0 && from < this.size)) return false;
    to = Math.max(0, Math.min(this.size - 1, to));
    if (to === from) return false;
    const o = this.order.slice(), [x] = o.splice(from, 1);
    o.splice(to, 0, x);
    this.edit(o, to);
    return true;
  }
  startNew() {
    if (this.empty) return;
    this.edit([], -1);
    this.number++;
  }

  undo() { return this.swap(this.past, this.future); }
  redo() { return this.swap(this.future, this.past); }
  swap(from, to) {
    const s = from.pop();
    if (!s) return false;
    to.push(this.snapshot());
    this.number = s.number; this.order = s.order; this.seek(s.head);
    return true;
  }

  // every image still needed: by the take, or by a step of undo or redo
  live() {
    const ids = new Set(this.order);
    for (const s of [...this.past, ...this.future]) for (const id of s.order) ids.add(id);
    return ids;
  }
  toJSON() { return { v: VERSION, number: this.number, order: this.order, head: this.head, sound: null }; }
}

export const pad = (n, w) => String(n).padStart(w, '0');
// minutes : seconds : frames
export function timecode(frame, fps) {
  const s = Math.floor(frame / fps);
  return `${pad(Math.floor(s / 60), 2)}:${pad(s % 60, 2)}:${pad(frame % fps, 2)}`;
}
