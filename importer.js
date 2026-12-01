// CSV-Import und automatische Zuordnung (ohne DOM) – getestet in tests/importer.test.js.
import { norm, has, parseNum, parseDate, fnv } from "./util.js";
import { KW, GENERIC, OTHER, TR } from "./defaults.js";

export const allCats = (S, t) => [...S.cats[t], OTHER];

export function decodeBytes(buf) {
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder("windows-1252").decode(buf); }
  return text.replace(/^﻿/, "");
}
export function parseCSV(text) {
  const head = text.slice(0, 5000), cnt = c => head.split(c).length - 1;
  const d = cnt(";") >= 5 ? ";" : cnt("\t") >= 5 ? "\t" : ",";
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === d) { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.map(r => r.map(x => x.trim()));
}
export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const L = rows[i].map(x => x.toLowerCase());
    if (L.some(x => /betrag|umsatz|soll|haben|amount/.test(x)) && L.some(x => /datum|buchungstag|valuta|wertstellung|date/.test(x))) return i;
  }
  return -1;
}
export function guessMap(h) {
  const L = h.map(x => x.toLowerCase());
  const idx = (re, ex) => L.findIndex(x => re.test(x) && !(ex && ex.test(x)));
  let d = idx(/buchungstag|buchungsdatum/); if (d < 0) d = idx(/^datum|datum$|^date/); if (d < 0) d = idx(/valuta|wertstellung/);
  let vd = idx(/valuta|wertstellung/); if (vd === d) vd = -1;
  const a = idx(/betrag|umsatz|amount/, /saldo|stand|art$|typ|währung|waehrung|ursprung|fremd|status/);
  const s = idx(/^soll$|^soll /), hb = idx(/^haben$|^haben /);
  const sh = idx(/^(soll\/haben|s\/h|soll-haben|kennzeichen)$/);
  const p = idx(/beg(ü|ue)nstigter|zahlungspflichtiger|empf(ä|ae)nger|auftraggeber|gegenpartei|^name|zahlungsbeteiligt|payee/, /iban|konto|bic|blz|nummer|id$/);
  let v = idx(/verwendungszweck|purpose/); if (v < 0) v = idx(/buchungstext|beschreibung|vorgang|^text|details/);
  const st = idx(/^status$|^info$|umsatzstatus|buchungsstatus/);
  return { d: Math.max(d, 0), vd, a: a >= 0 ? a : (s >= 0 && hb >= 0 ? "sh" : 0), s, h: hb, sh, p, v, st };
}
export function classify(S, t, payee, purpose) {
  const txt = norm(payee + " " + purpose), ok = [...allCats(S, t), TR];
  for (let i = S.rules.length - 1; i >= 0; i--) { const r = S.rules[i]; if (r.t === t && ok.includes(r.cat) && has(txt, r.k)) return { cat: r.cat, how: "Regel", rule: r.k }; }
  for (const [c, list] of Object.entries(KW[t])) if (ok.includes(c)) { const k = list.split(",").find(k => has(txt, k)); if (k) return { cat: c, how: "auto", rule: k }; }
  return { cat: OTHER, how: "offen" };
}
export function ruleKey(payee, purpose) {
  const clean = s => norm(s).replace(/[^a-zäöüß&+ ]/g, " ").replace(/\s+/g, " ").trim();
  let s = clean(payee); if (!s || GENERIC.test(s)) s = clean(purpose);
  s = s.split(" ").filter(w => w.length > 1).slice(0, 2).join(" ");
  return s.length >= 3 ? s : null;
}
export function learn(S, t, payee, purpose, cat) {
  const k = ruleKey(payee, purpose); if (!k || cat === OTHER) return null;
  S.rules = S.rules.filter(r => !(r.k === k && r.t === t)); S.rules.push({ k, t, cat }); return k;
}
export const otherAcc = (S, id) => (S.accounts.find(a => a.id !== id && a.kind === "spar") || S.accounts.find(a => a.id !== id) || {}).id || "";

const PENDING = /vorgemerkt|pending|ausstehend|nicht gebucht|in bearbeitung|offen/i;
export function buildRows(S, imp) {
  const { body, map, acc } = imp, seen = {}, out = [];
  for (const r of body) {
    let date = parseDate(r[map.d]), pending = map.st >= 0 && PENDING.test(r[map.st] || "");
    if (!date && map.vd >= 0) { date = parseDate(r[map.vd]); if (date) pending = true; }
    if (!date) continue;
    let amt = map.a === "sh" ? Math.abs(parseNum(r[map.h]) || 0) - Math.abs(parseNum(r[map.s]) || 0) : parseNum(r[map.a]);
    if (map.sh >= 0 && map.a !== "sh" && /^s/i.test(r[map.sh] || "")) amt = -Math.abs(amt);
    if (!isFinite(amt) || !amt) continue;
    const t = amt < 0 ? "out" : "in", cents = Math.round(Math.abs(amt) * 100);
    const payee = map.p >= 0 ? r[map.p] || "" : "", purpose = map.v >= 0 ? r[map.v] || "" : "";
    const key = acc + "|" + (pending ? "p|" : "") + date + "|" + (t === "out" ? -cents : cents) + "|" + norm(payee + " " + purpose).slice(0, 100);
    seen[key] = (seen[key] || 0) + 1;
    const id = "i" + fnv(key, 2166136261) + fnv(key, 99991) + (seen[key] > 1 ? "-" + seen[key] : "");
    const c = classify(S, t, payee, purpose);
    out.push({ id, date, type: t, amount: cents, payee, purpose, cat: c.cat, how: c.how, rule: c.rule, pending, changed: false });
  }
  for (const r of out) markDup(S, imp, r);
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
export function markDup(S, imp, r) {
  const near = (a, b) => Math.abs(new Date(a) - new Date(b)) <= 3 * 864e5;
  r.dup = "";
  if (S.entries.some(e => e.id === r.id)) r.dup = "bereits importiert";
  else if (r.cat === TR) {
    const o = otherAcc(S, imp.acc), from = r.type === "out" ? imp.acc : o, to = r.type === "out" ? o : imp.acc;
    if (S.entries.some(e => e.type === "tr" && e.amount === r.amount && near(e.date, r.date) && e.acc === from && e.to === to)) r.dup = "Umbuchung schon erfasst";
  } else if (S.entries.some(e => !e.imp && e.type === r.type && e.amount === r.amount && e.date === r.date && e.acc === imp.acc)) r.dup = "evtl. schon erfasst";
  r.on = !r.dup && !r.pending;
}
export function rowToEntry(S, imp, r, now) {
  const base = { id: r.id, amount: r.amount, date: r.date, memo: (r.payee || r.purpose).slice(0, 120), payee: r.payee.slice(0, 120), text: r.purpose.slice(0, 300),
    imp: true, sign: r.type, rule: r.rule || null, fix: false, created: now };
  if (r.cat === TR) { const o = otherAcc(S, imp.acc); return { ...base, type: "tr", cat: TR, acc: r.type === "out" ? imp.acc : o, to: r.type === "out" ? o : imp.acc, open: false }; }
  return { ...base, type: r.type, cat: r.cat, acc: imp.acc, open: r.how === "offen" };
}
