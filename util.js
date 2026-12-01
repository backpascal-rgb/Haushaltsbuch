// Kleine, reine Hilfsfunktionen (ohne DOM, außer $). Werden auch in den Tests benutzt.
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const eur0 = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export const fm = c => eur.format((c || 0) / 100);
export const fm0 = c => eur0.format(Math.round((c || 0) / 100));
export const fmS = c => (c > 0 ? "+" : c < 0 ? "−" : "") + eur.format(Math.abs(c || 0) / 100);
export const fmS0 = c => (c > 0 ? "+" : c < 0 ? "−" : "") + eur0.format(Math.abs(Math.round((c || 0) / 100)));
export const pad = n => String(n).padStart(2, "0");
export const dateStr = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const today = () => dateStr(new Date());
export const shift = (ym, k) => { let [y, m] = ym.split("-").map(Number); m += k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + "-" + pad(m); };
export const lastDay = ym => { const [y, m] = ym.split("-").map(Number); return new Date(y, m, 0).getDate(); };
export const monthEnd = ym => ym + "-" + pad(lastDay(ym));
export const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return dateStr(x); };
export const mName = (ym, o) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("de-DE", o || { month: "long", year: "numeric" }); };
export const dName = (d, o) => new Date(d + "T12:00:00").toLocaleDateString("de-DE", o || { weekday: "short", day: "numeric", month: "short" });
export const dShort = d => d.slice(8) + "." + d.slice(5, 7) + ".";
export const rnd = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
export const newId = () => Array.from(rnd(9), b => b.toString(36).padStart(2, "0")).join("");
export const norm = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
export const centsToInput = c => (c / 100).toFixed(2).replace(".", ",");
export function parseNum(s) {
  s = String(s || "").replace(/[\s €]|EUR/g, "").replace(/[−–]/g, "-");
  if (!s) return NaN;
  let neg = false;
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (/,\d{1,2}$/.test(s) || (s.includes(",") && !s.includes("."))) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  else s = s.replace(/,/g, "");
  const v = parseFloat(s);
  return neg ? -v : v;
}
export const parseAmt = s => { const v = Math.round(parseNum(s) * 100); return isFinite(v) && v > 0 ? v : null; };
export const parseSigned = s => { const v = Math.round(parseNum(s) * 100); return isFinite(v) ? v : null; };
export function parseDate(s) {
  s = String(s || "").trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + "-" + m[2] + "-" + m[3];
  if ((m = s.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{2,4})/))) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; return y + "-" + pad(m[2]) + "-" + pad(m[1]); }
  return null;
}
const reCache = new Map();
export function has(txt, kw) {
  let r = reCache.get(kw);
  if (!r) { r = new RegExp("(^|[^a-z0-9äöüß])" + kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^a-z0-9äöüß])"); reCache.set(kw, r); }
  return r.test(txt);
}
export function fnv(s, seed) { let h = seed >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
export const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
