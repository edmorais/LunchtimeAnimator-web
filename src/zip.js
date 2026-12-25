// ZIP files, stored without compression: pictures are compressed already.
//
// Pure: runs in Node too (test/export.test.js). Each file becomes a Blob of its
// own, which the browser can keep on disk, so a long take doesn't fill the memory.
let table = null;
export function crc32(b) {
  if (!table) { table = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[i] = c >>> 0; } }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) crc = table[(crc ^ b[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

export class Zip {
  parts = []; central = []; at = 0; count = 0; listed = 0;
  constructor(when = new Date()) {
    this.time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
    this.date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  }
  // what add() takes; a held frame is made once and added again under each number
  static file(bytes) { return { data: new Blob([bytes]), size: bytes.length, crc: crc32(bytes) }; }
  add(path, { data, size, crc }) {
    const name = new TextEncoder().encode(path);
    // the limits of the plain format, which every program can open
    if (this.at + size + this.listed + 200 + 3 * name.length > 0xFFFFFFFF || this.count >= 65535) throw new RangeError('Too large for a ZIP');
    const h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true);
    for (const [v, o] of [[h, 4], [c, 6]]) {
      v.setUint16(o, 20, true); v.setUint16(o + 6, this.time, true); v.setUint16(o + 8, this.date, true); v.setUint32(o + 10, crc, true);
      v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, name.length, true);
    }
    c.setUint32(42, this.at, true);
    this.parts.push(h.buffer, name, data); this.central.push(c.buffer, name);
    this.at += 30 + name.length + size; this.listed += 46 + name.length; this.count++;
  }
  finish() {
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, this.count, true); e.setUint16(10, this.count, true);
    e.setUint32(12, this.listed, true); e.setUint32(16, this.at, true);
    return new Blob([...this.parts, ...this.central, e.buffer], { type: 'application/zip' });
  }
}
