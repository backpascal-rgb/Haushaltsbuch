// Buchung: Detailansicht, Erfassen/Bearbeiten (inkl. Aufteilen und Vorlagen), Löschen.
import { $, esc, fm, today, newId, centsToInput, parseAmt, dName, mName } from "./util.js";
import { icon } from "./icons.js";
import { app, save, allCats } from "./store.js";
import { TR, SPLIT, OTHER } from "./defaults.js";
import { frequentCats, inMonth } from "./calc.js";
import { learn } from "./importer.js";
import { ui, render, toast, openSheet, closeSheet } from "./ui.js";
import { catIcon, accName, entryTitle, amountHTML } from "./shared.js";

const S = () => app.S;
const findE = id => S().entries.find(x => x.id === id);

export function deleteEntry(id) {
  const old = findE(id); if (!old) return;
  S().entries = S().entries.filter(x => x !== old); save(); closeSheet(); render();
  toast("Buchung gelöscht", () => { S().entries.push(old); save(); render(); });
}

/* ---------- Detailansicht ---------- */
export function openDetail(id) {
  const e = findE(id); if (!e) return;
  const c = e.type === "tr" ? TR : e.splits && e.splits.length ? SPLIT : e.cat;
  const rowsD = [["Datum", dName(e.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })]];
  if (e.type === "tr") rowsD.push(["Von", accName(e.acc)], ["Nach", e.to ? accName(e.to) : "Anderes Konto"]); else rowsD.push(["Konto", accName(e.acc)]);
  if (e.memo && e.memo !== e.payee) rowsD.push(["Notiz", e.memo]);
  if (e.payee) rowsD.push(["Empfänger", e.payee]);
  if (e.text) rowsD.push(["Zweck", e.text]);
  rowsD.push(["Herkunft", e.imp ? "Import" + (e.rule ? " · Stichwort „" + e.rule + "“" : e.open ? " · noch nicht zugeordnet" : "") : e.src ? "Fixkosten übernommen" : e.tpl ? "Vorlage" : "Von Hand erfasst"]);
  if (e.fix) rowsD.push(["Fixkosten", "kehrt monatlich wieder"]);
  let same = "";
  if (e.type !== "tr") {
    const key = e.payee || "", list = inMonth(S(), e.date.slice(0, 7)).filter(x => x.type === e.type && (key ? x.payee === key : x.cat === e.cat));
    if (list.length > 1) same = `<p class="hint" style="margin:0">${esc(mName(e.date.slice(0, 7), { month: "long" }))} ${key ? "bei " + esc(key) : "in " + esc(e.cat)}: ${list.length}× · ${esc(fm(list.reduce((s, x) => s + x.amount, 0)))}</p>`;
  }
  const P = openSheet(`<div class="shead"><span></span><button class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
    <div class="dhead">${catIcon(c, 56)}<div class="dv">${amountHTML(e)}</div><div class="hint" style="margin:0">${esc(entryTitle(e))}</div></div>
    ${e.splits && e.splits.length ? `<div class="list">${e.splits.map(s => `<div class="li2">${catIcon(s.cat, 28)}<span>${esc(s.cat)}</span><b class="num">${esc(fm(s.amount))}</b></div>`).join("")}</div>` : ""}
    <div class="list">${rowsD.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join("")}</div>
    ${same}
    <div class="grid2"><button class="btn pri" id="dEdit">${icon("edit", 20)} Bearbeiten</button><button class="btn danger-o" id="dDel">${icon("trash", 20)} Löschen</button></div>
    ${e.type !== "tr" ? `<button class="btn ghost block" id="dTpl">Als Vorlage speichern</button>` : ""}`);
  P.querySelector("#dEdit").addEventListener("click", () => openEdit(id));
  P.querySelector("#dDel").addEventListener("click", () => deleteEntry(id));
  P.querySelector("#dTpl")?.addEventListener("click", () => { addTemplate(e); closeSheet(); toast("Vorlage „" + (e.memo || e.cat) + "“ gespeichert"); });
}
function addTemplate(e) {
  S().templates.push({ id: newId(), name: (e.memo || e.cat).slice(0, 30), type: e.type, amount: e.amount, cat: e.cat, splits: e.splits || null, acc: e.acc });
  save();
}

/* ---------- Erfassen / Bearbeiten ---------- */
let sh = null;
const defAcc = () => (S().accounts.find(a => a.kind === "giro") || S().accounts[0] || {}).id || "";
export function openNew(prefill) {
  const acc0 = defAcc();
  sh = { type: "out", amount: 0, cat: "", acc: acc0, to: (S().accounts.find(a => a.id !== acc0 && a.kind === "spar") || S().accounts.find(a => a.id !== acc0) || {}).id || "",
    date: ui.month === today().slice(0, 7) ? today() : ui.month + "-01", memo: "", fix: false, splits: null, allCats: false, tpl: false, ...(prefill || {}) };
  sh.orig = null; drawEdit(true);
}
export function openEdit(id) {
  const e = findE(id); if (!e) return;
  sh = { ...e, splits: e.splits ? e.splits.map(s => ({ ...s })) : null, allCats: true, tpl: false, orig: e };
  drawEdit(false);
}
function accOpts(sel, withOther, noDepot) {
  return S().accounts.filter(a => !noDepot || a.kind !== "depot" || a.id === sel).map(a => `<option value="${esc(a.id)}"${a.id === sel ? " selected" : ""}>${esc(a.name)}</option>`).join("") + (withOther ? `<option value=""${!sel ? " selected" : ""}>Anderes Konto (nicht erfasst)</option>` : "");
}
function catChip(c) { return `<button type="button" data-c="${esc(c)}" class="cchip${c === sh.cat ? " on" : ""}">${catIcon(c, 24)}<span>${esc(c)}</span></button>`; }
function drawEdit(focus) {
  const t = sh.type, isNew = !sh.orig;
  let catsHTML = "";
  if (t !== "tr" && !sh.splits) {
    const all = allCats(t); if (sh.cat && !all.includes(sh.cat)) all.unshift(sh.cat);
    const fav = frequentCats(S(), t).filter(c => all.includes(c));
    const rest = all.filter(c => !fav.includes(c));
    const showAll = sh.allCats || !fav.length || (sh.cat && !fav.includes(sh.cat));
    catsHTML = `<div class="field"><span>Kategorie</span>${fav.length ? `<div class="catgrid">${fav.map(catChip).join("")}</div>` : ""}
      ${showAll ? `<div class="catgrid"${fav.length ? ' style="margin-top:8px"' : ""}>${rest.map(catChip).join("")}</div>` : `<button type="button" class="link sm" id="eAll">Alle Kategorien</button>`}
      <button type="button" class="link sm" id="eSplit">${icon("split", 18)} Auf mehrere Kategorien aufteilen</button></div>`;
  } else if (sh.splits) {
    const sum = sh.splits.reduce((s, x) => s + (x.amount || 0), 0), rest = (sh.amount || 0) - sum;
    catsHTML = `<div class="field"><span>Aufteilung</span><div class="list">${sh.splits.map((s, i) => `<div class="split"><select data-sc="${i}">${allCats(t).map(c => `<option${c === s.cat ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
      <input inputmode="decimal" data-sa="${i}" value="${s.amount ? centsToInput(s.amount) : ""}" placeholder="0,00" aria-label="Betrag Teil ${i + 1}"><button type="button" class="icon sm" data-sx="${i}" aria-label="Teil entfernen">${icon("x", 18)}</button></div>`).join("")}</div>
      <div class="r2"><button type="button" class="link sm" id="sAdd">${icon("plus", 18)} Teil hinzufügen</button><span class="num ${rest ? "bad" : "good"}" id="sRest">${rest ? "Rest " + esc(fm(rest)) : "passt"}</span></div>
      <button type="button" class="link sm" id="sOff">Aufteilung aufheben</button></div>`;
  }
  const tpls = isNew ? S().templates.filter(x => x.type === t) : [];
  const P = openSheet(`<form id="eF" class="stack" autocomplete="off" novalidate>
    <div class="shead"><h2 id="sheetTitle">${isNew ? "Neue Buchung" : "Buchung bearbeiten"}</h2><button type="button" class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
    <div class="seg" role="group" aria-label="Art"><button type="button" data-t="out" class="${t === "out" ? "on" : ""}">Ausgabe</button><button type="button" data-t="in" class="${t === "in" ? "on" : ""}">Einnahme</button><button type="button" data-t="tr" class="${t === "tr" ? "on" : ""}">Umbuchung</button></div>
    ${tpls.length ? `<div class="field"><span>Vorlagen · ein Tipp trägt ein</span><div class="chips">${tpls.map(x => `<button type="button" class="chip tpl" data-tpl="${esc(x.id)}">${catIcon(x.splits ? SPLIT : x.cat, 22)}${esc(x.name)}${x.amount ? " · " + esc(fm(x.amount)) : ""}</button>`).join("")}</div></div>` : ""}
    <label class="amount"><input id="eAmt" inputmode="decimal" placeholder="0,00" aria-label="Betrag in Euro" value="${sh.amount ? centsToInput(sh.amount) : ""}" enterkeyhint="done"><span>€</span></label>
    ${t === "tr" ? `<div class="grid2"><label class="field"><span>Von</span><select id="eAcc">${accOpts(sh.acc, true)}</select></label><label class="field"><span>Nach</span><select id="eTo">${accOpts(sh.to, true)}</select></label></div>`
      : catsHTML + (S().accounts.length > 1 ? `<label class="field"><span>Konto</span><select id="eAcc">${accOpts(sh.acc, false, true)}</select></label>` : "")}
    <div class="grid2"><label class="field"><span>Datum</span><input type="date" id="eDate" value="${esc(sh.date)}" required></label>
    <label class="field"><span>Notiz</span><input id="eMemo" maxlength="120" value="${esc(sh.memo || "")}" placeholder="optional"></label></div>
    ${t !== "tr" ? `<label class="chk"><input type="checkbox" id="eFix"${sh.fix ? " checked" : ""}> Fixkosten – kehrt jeden Monat wieder</label>
    <label class="chk"><input type="checkbox" id="eTpl"${sh.tpl ? " checked" : ""}> Zusätzlich als Vorlage speichern</label>` : ""}
    <p class="err" id="eErr"></p>
    <button class="btn pri block" id="eSave">${isNew ? "Eintragen" : "Speichern"}</button>
    ${!isNew ? `<button type="button" class="btn danger block" id="eDel">Buchung löschen</button>` : ""}</form>`);
  wireEdit(P);
  if (focus) P.querySelector("#eAmt").focus();
}
function readEdit() {
  const v = id => $(id);
  sh.amount = parseAmt(v("#eAmt").value) || 0;
  sh.date = v("#eDate").value || sh.date; sh.memo = v("#eMemo").value.trim();
  if (v("#eAcc")) sh.acc = v("#eAcc").value;
  if (v("#eTo")) sh.to = v("#eTo").value;
  if (v("#eFix")) sh.fix = v("#eFix").checked;
  if (v("#eTpl")) sh.tpl = v("#eTpl").checked;
  if (sh.splits) sh.splits.forEach((s, i) => { const a = document.querySelector(`[data-sa="${i}"]`), c = document.querySelector(`[data-sc="${i}"]`); if (a) s.amount = parseAmt(a.value) || 0; if (c) s.cat = c.value; });
}
function wireEdit(P) {
  P.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => {
    readEdit(); sh.type = b.dataset.t;
    if (sh.type !== "tr" && !allCats(sh.type).includes(sh.cat)) sh.cat = "";
    if (sh.type === "tr") { sh.splits = null; if (sh.acc === sh.to) sh.to = (S().accounts.find(a => a.id !== sh.acc) || {}).id || ""; }
    if (sh.splits) sh.splits.forEach(s => { if (!allCats(sh.type).includes(s.cat)) s.cat = OTHER; });
    drawEdit(false);
  }));
  P.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => { sh.cat = b.dataset.c; P.querySelectorAll("[data-c]").forEach(x => x.classList.toggle("on", x === b)); }));
  P.querySelector("#eAll")?.addEventListener("click", () => { readEdit(); sh.allCats = true; drawEdit(false); });
  P.querySelector("#eSplit")?.addEventListener("click", () => { readEdit(); const c = sh.cat || OTHER; sh.splits = [{ cat: c, amount: sh.amount }, { cat: OTHER, amount: 0 }]; drawEdit(false); });
  P.querySelector("#sOff")?.addEventListener("click", () => { readEdit(); sh.cat = sh.splits[0].cat; sh.splits = null; drawEdit(false); });
  P.querySelector("#sAdd")?.addEventListener("click", () => { readEdit(); const sum = sh.splits.reduce((s, x) => s + x.amount, 0); sh.splits.push({ cat: OTHER, amount: Math.max(0, sh.amount - sum) }); drawEdit(false); });
  P.querySelectorAll("[data-sx]").forEach(b => b.addEventListener("click", () => { readEdit(); sh.splits.splice(+b.dataset.sx, 1); if (sh.splits.length < 2) { sh.cat = (sh.splits[0] || {}).cat || ""; sh.splits = null; } drawEdit(false); }));
  const upd = () => { if (!sh.splits) return; readEdit(); const r = sh.amount - sh.splits.reduce((s, x) => s + x.amount, 0), el = $("#sRest"); el.textContent = r ? "Rest " + fm(r) : "passt"; el.className = "num " + (r ? "bad" : "good"); };
  P.querySelectorAll("[data-sa]").forEach(i => i.addEventListener("input", upd)); P.querySelector("#eAmt").addEventListener("input", upd);
  P.querySelectorAll("[data-tpl]").forEach(b => b.addEventListener("click", () => useTemplate(b.dataset.tpl)));
  P.querySelector("#eDel")?.addEventListener("click", () => deleteEntry(sh.orig.id));
  P.querySelector("#eF").addEventListener("submit", ev => { ev.preventDefault(); submitEdit(); });
}
function useTemplate(tid) {
  const x = S().templates.find(t => t.id === tid); if (!x) return;
  if (!x.amount) { readEdit(); Object.assign(sh, { type: x.type, cat: x.cat, acc: x.acc || sh.acc, memo: x.name, splits: x.splits ? x.splits.map(s => ({ ...s })) : null }); drawEdit(true); return; }
  const e = { id: newId(), type: x.type, amount: x.amount, cat: x.splits ? SPLIT : x.cat, splits: x.splits ? x.splits.map(s => ({ ...s })) : undefined, acc: x.acc || defAcc(), date: today(), memo: x.name, fix: false, tpl: true, created: Date.now() };
  if (!e.splits) delete e.splits;
  S().entries.push(e); save(); closeSheet(); render();
  toast(x.name + " " + fm(x.amount) + " eingetragen", () => { S().entries = S().entries.filter(y => y !== e); save(); render(); });
}
function submitEdit() {
  readEdit();
  const err = m => { $("#eErr").textContent = m; };
  if (!sh.amount) { $("#eAmt").focus(); return err("Bitte einen Betrag eingeben, z. B. 12,50."); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sh.date)) return err("Bitte ein Datum wählen.");
  if (sh.type === "tr") { if (sh.acc === sh.to) return err("Von- und Nach-Konto müssen verschieden sein."); if (!sh.acc && !sh.to) return err("Mindestens ein Konto muss erfasst sein."); }
  else if (sh.splits) { const r = sh.amount - sh.splits.reduce((s, x) => s + x.amount, 0); if (r) return err("Die Teile ergeben nicht den Gesamtbetrag (" + (r > 0 ? "es fehlen " : "zu viel: ") + fm(Math.abs(r)) + ")."); if (sh.splits.some(s => !s.amount)) return err("Jeder Teil braucht einen Betrag."); }
  else if (!sh.cat) return err("Bitte eine Kategorie wählen.");
  const o = sh.orig;
  const e = { ...(o || {}), id: o ? o.id : newId(), type: sh.type, amount: sh.amount, cat: sh.type === "tr" ? TR : sh.splits ? SPLIT : sh.cat, acc: sh.acc, date: sh.date, memo: sh.memo,
    fix: sh.type === "tr" ? false : sh.fix, open: false, created: o ? o.created : Date.now() };
  if (sh.type === "tr") e.to = sh.to; else delete e.to;
  if (sh.splits && sh.type !== "tr") e.splits = sh.splits.map(s => ({ cat: s.cat, amount: s.amount })); else delete e.splits;
  let learned = null;
  if (o && o.imp && !e.splits && (o.cat !== e.cat || o.type !== e.type)) { learned = learn(S(), o.sign || o.type, o.payee, o.text, e.cat, e.type === "tr" ? ((o.sign || o.type) === "out" ? e.to : e.acc) : undefined); if (learned) e.rule = learned; }
  if (o) S().entries[S().entries.findIndex(x => x.id === o.id)] = e; else S().entries.push(e);
  if (sh.tpl) addTemplate(e);
  save(); closeSheet();
  if (e.date.slice(0, 7) !== ui.month && ["home", "list", "budget"].includes(ui.view)) ui.month = e.date.slice(0, 7);
  render();
  toast(o ? (learned ? "Gespeichert – Regel „" + learned + "“ gemerkt" : "Gespeichert") : (e.type === "tr" ? "Umbuchung " : e.cat + " ") + fm(e.amount) + " eingetragen");
}
