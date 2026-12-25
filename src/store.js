// The take on this device, in IndexedDB. Pictures are kept as plain bytes,
// because some versions of Safari refuse to store Blobs.
//
//   take     'current' → Take.toJSON()
//   images   id → { type, bytes }          the full pictures
//   thumbs   id → { type, bytes, w, h }    small ones, with the full one's size
import { PREFIX } from './state.js';

const STORES = ['take', 'images', 'thumbs'];
let db = null;

export function open() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(PREFIX, 1);
    r.onupgradeneeded = () => { for (const s of STORES) r.result.createObjectStore(s); };
    r.onsuccess = () => { db = r.result; db.onversionchange = () => db.close(); ok(); };
    r.onerror = () => no(r.error);
  });
}
const result = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

// Phones may cut the connection while the app is in the background: open it again, once.
async function run(names, mode, work) {
  for (let again = false; ; again = true) {
    try { return await work(db.transaction(names, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined)); }
    catch (e) {
      if (again || !['InvalidStateError', 'UnknownError'].includes(e?.name)) throw e;
      await open();
    }
  }
}

export const load = () => run(STORES, 'readonly', async (t) => {
  const small = t.objectStore('thumbs');
  const [take, ids, thumbs, full] = await Promise.all([result(t.objectStore('take').get('current')), result(small.getAllKeys()), result(small.getAll()), result(t.objectStore('images').getAllKeys())]);
  const have = new Set(full);
  return { take, stored: full, thumbs: ids.map((id, i) => [id, thumbs[i]]).filter(([id]) => have.has(id)) };
});
export const read = (id) => run(['images'], 'readonly', (t) => result(t.objectStore('images').get(id)));

// Everything in one go or not at all, so the saved take never names a picture
// that isn't there.
export const write = ({ take, put = [], drop = [] }) => run(STORES, 'readwrite', (t) => new Promise((ok, no) => {
  t.oncomplete = () => ok();
  t.onabort = t.onerror = () => no(t.error || new Error('The save was cut short'));
  const full = t.objectStore('images'), small = t.objectStore('thumbs');
  for (const id of drop) { full.delete(id); small.delete(id); }
  for (const [id, e] of put) { full.put({ type: e.type, bytes: e.bytes }, id); small.put({ type: e.small.type, bytes: e.small.bytes, w: e.w, h: e.h }, id); }
  if (take) t.objectStore('take').put(take, 'current');
}));

// ------------------------------------------------------------------ one window at a time
// Two windows saving the same take would overwrite each other. The window that
// holds this lock has the take; another can only take it over. Resolves to
// false when another window has it.
export function claim(steal, lost) {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((ok) => {
    let mine = false;
    const wait = new AbortController();
    // a page being reloaded lets go a moment after the new one starts
    const t = setTimeout(() => wait.abort(), 1500);
    navigator.locks.request(PREFIX, steal ? { steal: true } : { signal: wait.signal }, () => {
      mine = true; clearTimeout(t); ok(true);
      return new Promise(() => {});
    }).catch(() => (mine ? lost() : ok(false)));
  });
}
