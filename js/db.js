// Penyimpanan lokal di HP (IndexedDB). Tidak ada data yang dikirim ke internet.
const NAME = 'antroform3', VER = 3;
let dbp = null;

function open() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('participants')) d.createObjectStore('participants', { keyPath: 'code' });
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('wall')) d.createObjectStore('wall', { keyPath: 'id' }); // uji dinding (versi 2)
      if (!d.objectStoreNames.contains('depth')) d.createObjectStore('depth', { keyPath: 'id' }); // uji kedalaman (versi 3)
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'k' });
    };
    r.onblocked = () => alert('AntroForm versi lama masih terbuka di tab lain. Tutup semua tab AntroForm, lalu buka lagi. Data tidak hilang.');
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const db = {
  get: (store, key) => tx(store, 'readonly', s => req(s.get(key))),
  all: (store) => tx(store, 'readonly', s => req(s.getAll())),
  put: (store, val) => tx(store, 'readwrite', s => req(s.put(val))),
  del: (store, key) => tx(store, 'readwrite', s => req(s.delete(key))),
  clear: (store) => tx(store, 'readwrite', s => req(s.clear())),
};

export async function getSetting(k, def) {
  const r = await db.get('kv', k);
  return r ? r.v : def;
}
export const setSetting = (k, v) => db.put('kv', { k, v });

export const DEFAULTS = {
  distance_m: 4, cam_height_mm: 700, phone_model: '', lens_note: '1×',
  level_limit_deg: 0.5, ref_marker_mm: 25, roll_offset: 0, pitch_offset: 0, strict_pose: true, wall_distance_m: null,
  assistant: '', measurer: '',
};
export async function settings() {
  const out = {};
  for (const [k, v] of Object.entries(DEFAULTS)) out[k] = await getSetting(k, v);
  return out;
}

export async function storageInfo() {
  let persisted = false, usage = 0, quota = 0;
  try { persisted = await navigator.storage?.persisted?.(); } catch { }
  try { const e = await navigator.storage?.estimate?.(); usage = e?.usage || 0; quota = e?.quota || 0; } catch { }
  return { persisted, usage, quota };
}
export async function requestPersist() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
