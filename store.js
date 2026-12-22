// Datenstand im Speicher + verschlüsseltes Speichern.
import { inDaily } from "./calc.js";
import { encJSON } from "./crypto.js";
import { kvPut } from "./db.js";
import { DEF_CATS, DEF_META, DEF_NODAILY, OTHER, TR } from "./defaults.js";

export const app = { S: null, KEY: null, onSaveError: null };

export function freshState(now = Date.now()) {
  return {
    v: 3, created: now, onboarded: false,
    entries: [], rules: [], templates: [], reserves: [],
    cats: { out: [...DEF_CATS.out], in: [...DEF_CATS.in] }, catMeta: {}, kwNames: { out: {}, in: {} },
    budgets: {}, budgetOv: {}, rollover: {},
    accounts: [
      { id: "giro", name: "Girokonto", kind: "giro", start: 0, startDate: "", snaps: [] },
      { id: "spar", name: "Tagesgeld", kind: "spar", start: 0, startDate: "", snaps: [] },
      { id: "depot", name: "Depot", kind: "depot", start: 0, startDate: "", snaps: [] }
    ],
    daily: {}, closed: {}, dismiss: {}, lastBackup: 0
  };
}
// Ältere Datenstände auf die aktuelle Struktur bringen.
export function migrate(S) {
  const f = freshState(S.created || Date.now());
  for (const k of Object.keys(f)) if (S[k] === undefined) S[k] = f[k];
  if (!S.accounts.length) S.accounts = f.accounts;
  for (const a of S.accounts) { if (a.startDate === undefined) a.startDate = ""; if (!a.snaps) a.snaps = []; }
  if ((S.v || 1) < 2) {
    for (const a of S.accounts) if (a.kind === "spar" && a.name === "Sparkonto") a.name = "Tagesgeld";
    if (!S.accounts.some(a => a.kind === "depot")) S.accounts.push({ id: "depot", name: "Depot", kind: "depot", start: 0, startDate: "", snaps: [] });
    if (!S.cats.in.includes("Zinsen & Dividenden")) S.cats.in.push("Zinsen & Dividenden");
    S.onboarded = S.entries.length > 0;
    S.v = 2;
  }
  if (S.v < 3) {
    // Früher umbenannte Standardkategorien am mitgenommenen Aussehen erkennen und ihre Stichwörter wieder verknüpfen.
    for (const t of ["out", "in"]) for (const old of DEF_CATS[t]) {
      if (S.cats[t].includes(old)) continue;
      const [c, i] = DEF_META[old], hits = S.cats[t].filter(n => !DEF_CATS[t].includes(n) && S.catMeta[n] && S.catMeta[n].c === c && S.catMeta[n].i === i);
      if (hits.length !== 1) continue;
      S.kwNames[t][old] = hits[0];
      if (t === "out" && DEF_NODAILY.includes(old) && !(hits[0] in S.daily)) S.daily[hits[0]] = false;
    }
    S.v = 3;
  }
  return S;
}
export const allCats = t => [...app.S.cats[t], OTHER];
export function meta(cat) {
  const m = (app.S && app.S.catMeta[cat]) || DEF_META[cat];
  if (m) return Array.isArray(m) ? { c: m[0], i: m[1] } : m;
  let h = 0; for (const ch of cat) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { c: (h % 12) + 1, i: "tag" };
}
export function renameCat(s, t, old, nw) {
  s.cats[t] = s.cats[t].map(c => c === old ? nw : c);
  if (s.catMeta[old]) { s.catMeta[nw] = s.catMeta[old]; delete s.catMeta[old]; } else s.catMeta[nw] = meta(old);
  const kn = s.kwNames[t], orig = Object.keys(kn).find(k => kn[k] === old) || (DEF_CATS[t].includes(old) ? old : null);
  if (orig) { if (orig === nw) delete kn[orig]; else kn[orig] = nw; }
  if (t === "out") {
    s.daily[nw] = inDaily(s, old); delete s.daily[old];
    if (s.budgets[old]) { s.budgets[nw] = s.budgets[old]; delete s.budgets[old]; }
    for (const o of Object.values(s.budgetOv)) if (old in o) { o[nw] = o[old]; delete o[old]; }
    if (s.rollover[old]) { s.rollover[nw] = s.rollover[old]; delete s.rollover[old]; }
  }
  s.rules.forEach(r => { if (r.t === t && r.cat === old) r.cat = nw; });
  s.templates.forEach(x => { if (x.type === t && x.cat === old) x.cat = nw; (x.splits || []).forEach(p => { if (p.cat === old) p.cat = nw; }); });
  let n = 0; s.entries.forEach(e => { if (e.type !== t) return; if (e.cat === old) { e.cat = nw; n++; } (e.splits || []).forEach(p => { if (p.cat === old) { p.cat = nw; n++; } }); });
  return n;
}
export const isTR = c => c === TR;

let chain = Promise.resolve(), saveT = 0;
export function save() { clearTimeout(saveT); saveT = setTimeout(flush, 250); }
export function flush() {
  clearTimeout(saveT);
  if (!app.KEY || !app.S) return chain;
  const key = app.KEY, snap = app.S;
  chain = chain.then(async () => { await kvPut("data", await encJSON(snap, key)); })
    .catch(e => { if (app.onSaveError) app.onSaveError(e); });
  return chain;
}
