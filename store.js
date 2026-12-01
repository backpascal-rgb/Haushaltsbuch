// Datenstand im Speicher + verschlüsseltes Speichern.
import { encJSON } from "./crypto.js";
import { kvPut } from "./db.js";
import { DEF_CATS, DEF_META, OTHER, TR } from "./defaults.js";

export const app = { S: null, KEY: null, onSaveError: null };

export function freshState(now = Date.now()) {
  return {
    v: 2, created: now, onboarded: false,
    entries: [], rules: [], templates: [], reserves: [],
    cats: { out: [...DEF_CATS.out], in: [...DEF_CATS.in] }, catMeta: {},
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
  return S;
}
export const allCats = t => [...app.S.cats[t], OTHER];
export function meta(cat) {
  const m = (app.S && app.S.catMeta[cat]) || DEF_META[cat];
  if (m) return Array.isArray(m) ? { c: m[0], i: m[1] } : m;
  let h = 0; for (const ch of cat) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { c: (h % 12) + 1, i: "tag" };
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
