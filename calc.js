// Reine Berechnungen auf dem Datenstand S (ohne DOM) – getestet in calc.test.js.
import { shift, monthEnd, lastDay, addDays, today as todayStr } from "./util.js";
import { DEF_NODAILY } from "./defaults.js";
import { ruleKey } from "./importer.js";
export const inDaily = (S, cat) => (S.daily && cat in S.daily ? S.daily[cat] : !DEF_NODAILY.includes(cat));

export const catParts = e => (e.splits && e.splits.length ? e.splits.map(s => [s.cat, s.amount]) : [[e.cat, e.amount]]);
export const inMonth = (S, ym) => S.entries.filter(e => e.date.slice(0, 7) === ym);
export function sums(list) { let i = 0, o = 0; for (const e of list) { if (e.type === "in") i += e.amount; else if (e.type === "out") o += e.amount; } return { i, o, s: i - o }; }

/* ---------- Kontostände ---------- */
export function delta(e, id) {
  if (e.type === "in") return e.acc === id ? e.amount : 0;
  if (e.type === "out") return e.acc === id ? -e.amount : 0;
  if (e.type === "tr") return (e.to === id ? e.amount : 0) - (e.acc === id ? e.amount : 0);
  return 0;
}
// Anker = bekannter Kontostand: Startsaldo am Stichtag und (beim Depot) eingetragene Werte.
export function anchors(acc) {
  const a = [{ d: acc.startDate || "", v: acc.start || 0, at: acc.startDate ? (acc.startAt || 0) : 0 }];
  for (const s of acc.snaps || []) a.push({ d: s.d, v: s.v, at: Infinity });
  return a.sort((x, y) => x.d.localeCompare(y.d) || (x.at - y.at));
}
const after = (e, a) => a.d === "" || e.date > a.d || (e.date === a.d && (e.created || 0) > a.at);
export function balanceAt(S, acc, date) {
  const A = anchors(acc), id = acc.id;
  let a = null; for (const x of A) if (x.d <= date) a = x;
  let v;
  if (a) { v = a.v; for (const e of S.entries) if (e.date <= date && after(e, a)) v += delta(e, id); }
  else { a = A[0]; v = a.v; for (const e of S.entries) if (e.date > date && !after(e, a)) v -= delta(e, id); }
  return v;
}
export const balance = (S, acc) => balanceAt(S, acc, "9999-12-31");
export const netWorthAt = (S, date) => S.accounts.reduce((s, a) => s + balanceAt(S, a, date), 0);
export const netWorth = S => netWorthAt(S, "9999-12-31");
export function accDelta(S, acc, ym) { return balanceAt(S, acc, monthEnd(ym)) - balanceAt(S, acc, monthEnd(shift(ym, -1))); }
export function depotInfo(S, acc) {
  const A = anchors(acc), first = A[0];
  let contrib = 0; for (const e of S.entries) if (after(e, first)) contrib += delta(e, acc.id);
  const value = balance(S, acc), invested = first.v + contrib;
  const lastSnap = (acc.snaps || []).slice().sort((x, y) => x.d.localeCompare(y.d)).pop() || null;
  return { value, invested, gain: value - invested, lastSnap };
}
// Erster Monat mit echten Daten (Buchung, Stichtag oder Depotwert) – davor wird nichts erfunden.
export function dataStart(S) {
  let d = null; const take = x => { if (x && (!d || x < d)) d = x; };
  for (const e of S.entries) take(e.date);
  for (const a of S.accounts) { take(a.startDate); for (const s of a.snaps || []) take(s.d); }
  return d ? d.slice(0, 7) : null;
}
export function netWorthSeries(S, endYm, n = 12) {
  const st = dataStart(S) || endYm, out = [];
  for (let k = n - 1; k >= 0; k--) { const ym = shift(endYm, -k); if (ym >= st || k === 0) out.push({ ym, v: netWorthAt(S, monthEnd(ym)) }); }
  return out;
}

/* ---------- Budgets ---------- */
export const budgetFor = (S, ym, cat) => { const o = (S.budgetOv || {})[ym]; return o && cat in o ? o[cat] : (S.budgets[cat] || 0); };
export function spentBy(S, ym) { const m = {}; for (const e of inMonth(S, ym)) if (e.type === "out") for (const [c, a] of catParts(e)) m[c] = (m[c] || 0) + a; return m; }
export function carry(S, ym, cat) {
  const from = (S.rollover || {})[cat]; if (!from || ym <= from) return 0;
  let c = 0; for (let m = from; m < ym; m = shift(m, 1)) c += budgetFor(S, m, cat) - (spentBy(S, m)[cat] || 0);
  return c;
}
export function budgetSummary(S, ym) {
  const sp = spentBy(S, ym), names = new Set([...Object.keys(S.budgets), ...Object.keys((S.budgetOv || {})[ym] || {})]);
  const cats = [];
  for (const cat of names) { const b = budgetFor(S, ym, cat); if (b <= 0) continue; const cr = carry(S, ym, cat); cats.push({ cat, budget: b, carry: cr, avail: b + cr, spent: sp[cat] || 0 }); }
  cats.sort((a, b) => b.spent / b.avail - a.spent / a.avail);
  return { cats, total: cats.reduce((s, c) => s + c.avail, 0), spent: cats.reduce((s, c) => s + c.spent, 0), spentAll: Object.values(sp).reduce((s, v) => s + v, 0), byCat: sp };
}
export function freeToday(S, now = todayStr()) {
  const ym = now.slice(0, 7), cats = budgetSummary(S, ym).cats.filter(c => inDaily(S, c.cat));
  if (!cats.length) return null;
  const sum = { total: cats.reduce((s, c) => s + c.avail, 0), spent: cats.reduce((s, c) => s + c.spent, 0) }, set = new Set(cats.map(c => c.cat));
  let spentToday = 0; for (const e of S.entries) if (e.type === "out" && e.date === now) for (const [c, a] of catParts(e)) if (set.has(c)) spentToday += a;
  const daysLeft = lastDay(ym) - +now.slice(8) + 1, before = sum.spent - spentToday;
  return { free: Math.round((sum.total - before) / daysLeft) - spentToday, rest: sum.total - sum.spent, daysLeft, total: sum.total };
}
export const reservesMonthly = S => (S.reserves || []).reduce((s, r) => s + Math.round(r.amount / 12), 0);

/* ---------- Fixkosten ---------- */
// Vergleicht die Fixkosten des Vormonats mit den Buchungen in ym: Was fehlt noch, was ist (z. B. per Import) schon da?
export function fixStatus(S, ym) {
  const cur = inMonth(S, ym), prev = inMonth(S, shift(ym, -1)).filter(e => e.fix), used = new Set(), matched = [];
  const key = e => ruleKey(e.payee || e.memo || "", e.text || "");
  let open = prev;
  const pass = same => { open = open.filter(p => { const c = cur.find(x => !used.has(x) && same(p, x)); if (!c) return true; used.add(c); matched.push([p, c]); return false; }); };
  const alike = (p, x) => x.type === p.type && x.acc === p.acc;
  pass((p, x) => x.src && x.src === (p.src || p.id));
  pass((p, x) => alike(p, x) && x.amount === p.amount && key(p) && key(p) === key(x));
  pass((p, x) => alike(p, x) && x.amount === p.amount && x.cat === p.cat);
  // Gleicher Empfänger, leicht veränderter Betrag (z. B. Preiserhöhung)
  pass((p, x) => alike(p, x) && key(p) && key(p) === key(x) && Math.abs(x.amount - p.amount) <= p.amount * 0.25);
  return { missing: open, matched };
}
// Frisch importierte Buchungen übernehmen das Fixkosten-Merkmal vom Vormonat, sonst reißt die Kette ab.
export function inheritFix(S, ids) {
  const months = [...new Set(S.entries.filter(e => ids.has(e.id)).map(e => e.date.slice(0, 7)))].sort();
  for (const ym of months) for (const [, c] of fixStatus(S, ym).matched) if (ids.has(c.id) && c.type !== "tr") c.fix = true;
}

// Was im Monat übrig bleibt. Im laufenden Monat sind Fixkosten, die noch fehlen, schon abgezogen –
// sonst sieht der Monatsanfang zu gut aus.
export function monthLeft(S, ym, now = todayStr()) {
  const { i, o } = sums(inMonth(S, ym));
  const openFix = ym === now.slice(0, 7) ? fixStatus(S, ym).missing.reduce((s, e) => s + (e.type === "out" ? e.amount : 0), 0) : 0;
  return { i, o, openFix, left: i - o - openFix };
}

/* ---------- Bilanz und Statistik ---------- */
// Monate im Jahr von ym, für die es Buchungen geben kann (ab der ersten Buchung) – Teiler für Durchschnitte.
export function monthsWithData(S, ym) {
  const f = (firstDate(S) || ym).slice(0, 7), jan = ym.slice(0, 4) + "-01", from = f > jan ? f : jan;
  return Math.max(1, +ym.slice(5) - +from.slice(5) + 1);
}
export function firstDate(S) { let d = null; for (const e of S.entries) if (!d || e.date < d) d = e.date; return d; }
export function balanceSheet(S, now = todayStr()) {
  const d0 = firstDate(S); if (!d0) return null;
  const { i, o, s } = sums(S.entries);
  return { from: d0, i, o, s, rate: i ? s / i : 0, nwStart: netWorthAt(S, addDays(d0, -1)), nwNow: netWorthAt(S, now) };
}
export function frequentCats(S, type, n = 4, now = todayStr()) {
  const since = addDays(now, -90), cnt = {};
  for (const e of S.entries) if (e.type === type && e.date >= since) for (const [c] of catParts(e)) cnt[c] = (cnt[c] || 0) + 1;
  return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, n);
}
export function dayTotals(S, ym) { const m = {}; for (const e of inMonth(S, ym)) if (e.type === "out") m[e.date] = (m[e.date] || 0) + e.amount; return m; }
