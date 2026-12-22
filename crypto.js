// Verschlüsselung: AES-256-GCM. Der Datenschlüssel wird mit Passwort und mit
// Wiederherstellungsschlüssel verpackt (PBKDF2-SHA-256).
import { rnd, unb64 } from "./util.js";

export const PW_ITER = 600000, RK_ITER = 150000;
const subtle = () => globalThis.crypto.subtle;
const te = new TextEncoder(), td = new TextDecoder();

export async function kek(secret, salt, it) {
  const base = await subtle().importKey("raw", te.encode(secret), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", salt, iterations: it, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
export async function wrapK(key, k) { const iv = rnd(12); return { iv, ct: new Uint8Array(await subtle().wrapKey("raw", key, k, { name: "AES-GCM", iv })) }; }
export const unwrapK = (w, k) => subtle().unwrapKey("raw", w.ct, k, { name: "AES-GCM", iv: w.iv }, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
export const newDataKey = () => subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
export async function encJSON(obj, key) { const iv = rnd(12); return { iv, ct: new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, te.encode(JSON.stringify(obj)))) }; }
export async function decJSON(b, key) { return JSON.parse(td.decode(await subtle().decrypt({ name: "AES-GCM", iv: b.iv }, key, b.ct))); }

const RK_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function genRK() { const b = rnd(20); let bits = 0, val = 0, out = ""; for (const x of b) { val = ((val << 8) | x) & 0xffff; bits += 8; while (bits >= 5) { out += RK_ABC[(val >>> (bits - 5)) & 31]; bits -= 5; } } return out; }
export const fmtRK = s => s.match(/.{1,4}/g).join("-");
export const normRK = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function makeMeta(dataKey, pw, rk, it = PW_ITER, rit = RK_ITER) {
  const salt = rnd(16), rsalt = rnd(16);
  return { v: 1, it, rit, salt, rsalt, wp: await wrapK(dataKey, await kek(pw, salt, it)), wr: await wrapK(dataKey, await kek(rk, rsalt, rit)), at: Date.now() };
}
export async function unlockPw(meta, pw) { return unwrapK(meta.wp, await kek(pw, meta.salt, meta.it)); }
export async function unlockRK(meta, rk) { return unwrapK(meta.wr, await kek(normRK(rk), meta.rsalt, meta.rit)); }
export async function setPassword(meta, key, pw, it = PW_ITER) { const salt = rnd(16); return { ...meta, salt, it, wp: await wrapK(key, await kek(pw, salt, it)) }; }
export async function setRK(meta, key, rk, rit = RK_ITER) { const rsalt = rnd(16); return { ...meta, rsalt, rit, wr: await wrapK(key, await kek(normRK(rk), rsalt, rit)) }; }

// Sicherungsdatei vollständig prüfen und umwandeln, BEVOR irgendetwas auf dem Gerät ersetzt wird. Wirft bei jedem Mangel.
export function parseBackup(text) {
  const j = JSON.parse(text); if (!j || j.format !== "haushaltsbuch-backup") throw new Error("format");
  const bytes = (s, min, max = Infinity) => { const u = unb64(s); if (typeof s !== "string" || u.length < min || u.length > max) throw new Error("bytes"); return u; };
  const box = (w, min, max) => ({ iv: bytes(w.iv, 12, 12), ct: bytes(w.ct, min, max) });
  const iter = n => { if (!Number.isInteger(n) || n < 1 || n > 1e7) throw new Error("iter"); return n; };
  const m = j.meta;
  return { created: j.created, data: box(j.data, 17), meta: { v: m.v, it: iter(m.it), rit: iter(m.rit), salt: bytes(m.salt, 16, 16), rsalt: bytes(m.rsalt, 16, 16), wp: box(m.wp, 48, 48), wr: box(m.wr, 48, 48), at: Date.now() } };
}
