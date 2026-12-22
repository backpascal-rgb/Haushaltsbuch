// CSV-Import und automatische Zuordnung (ohne DOM) – getestet in importer.test.js.
import { norm, has, parseNum, parseDate, fnv, dShort } from "./util.js";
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
// Umbenannte Standardkategorien behalten ihre eingebauten Stichwörter (S.kwNames: alter Name → neuer Name).
const kwCat = (S, t, c) => ((S.kwNames || {})[t] || {})[c] || c;
export function classify(S, t, payee, purpose) {
  const txt = norm(payee + " " + purpose), ok = [...allCats(S, t), TR];
  for (let i = S.rules.length - 1; i >= 0; i--) { const r = S.rules[i]; if (r.t === t && ok.includes(r.cat) && has(txt, r.k)) return { cat: r.cat, how: "Regel", rule: r.k, to: r.to }; }
  let hit = null;
  for (const [c0, list] of Object.entries(KW[t])) {
    const cat = kwCat(S, t, c0); if (!ok.includes(cat)) continue;
    // Der erste Treffer gilt – außer ein genauerer enthält ihn („uber eats“ schlägt „uber“).
    for (const k of list.split(",")) if (has(txt, k) && (!hit || (k !== hit.rule && k.includes(hit.rule)))) hit = { cat, how: "auto", rule: k };
  }
  return hit || { cat: OTHER, how: "offen" };
}
export function ruleKey(payee, purpose) {
  const clean = s => norm(s).replace(/[^a-zäöüß&+ ]/g, " ").replace(/\s+/g, " ").trim();
  let s = clean(payee); if (!s || GENERIC.test(s)) s = clean(purpose);
  s = s.split(" ").filter(w => w.length > 1).slice(0, 2).join(" ");
  return s.length >= 3 ? s : null;
}
// to: Gegenkonto, nur bei Umbuchungen.
export function learn(S, t, payee, purpose, cat, to) {
  const k = ruleKey(payee, purpose); if (!k || cat === OTHER) return null;
  const r = { k, t, cat }; if (cat === TR && to !== undefined) r.to = to;
  S.rules = S.rules.filter(r => !(r.k === k && r.t === t)); S.rules.push(r); return k;
}
export const otherAcc = (S, id) => (S.accounts.find(a => a.id !== id && a.kind === "spar") || S.accounts.find(a => a.id !== id) || {}).id || "";
// Gegenkonto einer Umbuchung aus dem Text erraten. "" = Konto wird in der App nicht geführt.
const KIND_WORDS = [["depot", /depot|wertpapier|broker|(^|[^a-z])etf([^a-z]|$)/], ["kredit", /kreditkart/], ["spar", /tagesgeld|sparkonto/]];
export function guessOther(S, id, payee, purpose) {
  const txt = norm(payee + " " + purpose), own = (S.accounts.find(a => a.id === id) || {}).kind, others = S.accounts.filter(a => a.id !== id);
  const named = others.find(a => norm(a.name).length > 3 && has(txt, norm(a.name))); if (named) return named.id;
  for (const [kind, re] of KIND_WORDS) if (kind !== own && re.test(txt)) return (others.find(a => a.kind === kind) || {}).id || "";
  return otherAcc(S, id);
}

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
    const known = c.to === "" || (c.to !== acc && S.accounts.some(a => a.id === c.to));
    out.push({ id, date, type: t, amount: cents, payee, purpose, cat: c.cat, to: known ? c.to : guessOther(S, acc, payee, purpose), how: c.how, rule: c.rule, pending, changed: false });
  }
  markDups(S, imp, out);
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
// Doppelte erkennen. Banken buchen oft erst Tage später, darum zählt ein Zeitfenster statt nur desselben Tages.
// Jede vorhandene Buchung deckt höchstens eine Zeile ab: Zwei gleiche Einkäufe bleiben zwei.
const DAYS = { hand: 5, fix: 10, tr: 3 };
export function markDups(S, imp, rows) {
  const byId = new Map(); for (const e of S.entries) { byId.set(e.id, e); if (e.bank) byId.set(e.bank, e); }
  const used = new Set(), found = new Map(), pairs = [];
  for (const r of rows) { const e = byId.get(r.id); if (e) { used.add(e); found.set(r, { dup: e.id === r.id ? "bereits importiert" : "schon erfasst" }); } }
  for (const r of rows) {
    if (found.has(r)) continue;
    const from = r.type === "out" ? imp.acc : r.to, to = r.type === "out" ? r.to : imp.acc;
    for (const e of S.entries) {
      if (e.amount !== r.amount || used.has(e) || e.bank) continue;
      let max;
      if (r.cat === TR) { if (e.type !== "tr" || e.acc !== from || e.to !== to) continue; max = DAYS.tr; }
      else { if (e.imp || e.type !== r.type || e.acc !== imp.acc) continue; max = e.src ? DAYS.fix : DAYS.hand; }
      const dist = Math.round(Math.abs(new Date(e.date) - new Date(r.date)) / 864e5);
      if (dist <= max) pairs.push({ r, e, dist });
    }
  }
  pairs.sort((a, b) => a.r.pending - b.r.pending || a.dist - b.dist);
  for (const { r, e } of pairs) {
    if (found.has(r) || used.has(e)) continue;
    used.add(e);
    found.set(r, { dup: r.cat === TR ? "Umbuchung schon erfasst" : e.date === r.date ? "evtl. schon erfasst" : "evtl. schon erfasst am " + dShort(e.date), of: e.id });
  }
  for (const r of rows) {
    const f = found.get(r) || { dup: "" }, first = r.dup === undefined, was = !!r.dup;
    r.dup = f.dup; r.dupOf = f.of || null;
    if (first || was !== !!r.dup) r.on = !r.dup && !r.pending; // eigene Häkchen sonst nicht überschreiben
  }
}
// Ausgelassene Doppelte mit der vorhandenen Buchung verknüpfen, damit spätere Importe sie sicher erkennen.
export function linkDups(S, rows) {
  for (const r of rows) if (!r.on && r.dupOf && !r.pending) { const e = S.entries.find(x => x.id === r.dupOf); if (e) e.bank = r.id; }
}
export function rowToEntry(S, imp, r, now) {
  const base = { id: r.id, amount: r.amount, date: r.date, memo: (r.payee || r.purpose).slice(0, 120), payee: r.payee.slice(0, 120), text: r.purpose.slice(0, 300),
    imp: true, sign: r.type, rule: r.rule || null, fix: false, created: now };
  if (r.cat === TR) { const o = r.to; return { ...base, type: "tr", cat: TR, acc: r.type === "out" ? imp.acc : o, to: r.type === "out" ? o : imp.acc, open: false }; }
  return { ...base, type: r.type, cat: r.cat, acc: imp.acc, open: r.how === "offen" };
}
