// IndexedDB: ein einfacher Schlüssel-Wert-Speicher. Enthält nur verschlüsselte Daten und die verpackten Schlüssel.
let DBH = null;
function idb() {
  if (DBH) return Promise.resolve(DBH);
  return new Promise((res, rej) => {
    const r = indexedDB.open("haushaltsbuch", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => { DBH = r.result; res(DBH); };
    r.onerror = () => rej(r.error);
  });
}
async function kv(mode, fn) {
  const d = await idb();
  return new Promise((res, rej) => {
    const t = d.transaction("kv", mode), st = t.objectStore("kv"); let out;
    const r = fn(st); if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
export const kvGet = k => kv("readonly", s => s.get(k));
export const kvPut = (k, v) => kv("readwrite", s => s.put(v, k));
export const kvDel = k => kv("readwrite", s => s.delete(k));
export const kvClear = () => kv("readwrite", s => s.clear());
// Alles ersetzen in EINER Transaktion: Entweder steht danach der neue Stand komplett da oder unverändert der alte.
export const kvReplaceAll = obj => kv("readwrite", s => { s.clear(); for (const [k, v] of Object.entries(obj)) s.put(v, k); });
export const kvPutMany = obj => kv("readwrite", s => { for (const [k, v] of Object.entries(obj)) s.put(v, k); });
