// Übersicht: ein grober Blick auf Monat, Konten und letzte Buchungen. Budgets haben ihre eigene Ansicht.
import { $, esc, fm, fm0, fmS, fmS0, shift, mName, today, monthEnd, parseSigned } from "./util.js";
import { icon } from "./icons.js";
import { app, save } from "./store.js";
import { inMonth, sums, spentBy, budgetSummary, monthLeft, netWorth, balance, accDelta, depotInfo } from "./calc.js";
import { ui, render, go, toast, registerView, keep } from "./ui.js";
import { rowHTML, wireRows, catIcon } from "./shared.js";
import { openNew } from "./entry.js";

const S = () => app.S;
export const ACC_LOOK = { giro: ["c3", "bank"], spar: ["c7", "piggy"], depot: ["c1", "chart"], kredit: ["c8", "wallet"], bar: ["c10", "cash"], sonst: ["c12", "bank"] };
const long = ym => mName(ym, { month: "long" });
function heroHTML(ym) {
  const cm = today().slice(0, 7), pm = shift(ym, -1), m = monthLeft(S(), ym), prev = inMonth(S(), pm), max = Math.max(m.i, m.o, 1);
  const word = ym < cm ? (m.left < 0 ? "fehlten dir" : "blieben dir") : m.left < 0 ? "fehlen dir bisher" : "bleiben dir bisher";
  const bar = (v, cls, l) => `<div class="hb"><i class="${cls}" style="width:${Math.max(3, v / max * 60).toFixed(1)}%"></i><span><b class="num">${esc(fm0(v))}</b> ${l}</span></div>`;
  return `<section class="hero"><h1>Im ${esc(long(ym))} ${word}</h1>
    <div class="hv num">${esc(fm0(Math.abs(m.left)))}</div>
    ${m.openFix ? `<p>${esc(fm0(m.openFix))} offene Fixkosten schon abgezogen.</p>` : ""}
    ${prev.length ? `<p>Im ${esc(long(pm))} waren es ${esc(fm0(sums(prev).s).replace("-", "−"))}.</p>` : ""}
    <div class="hbs">${bar(m.i, "hin", "rein")}${bar(m.o, "hout", "raus")}</div></section>`;
}
function accRow(a, ym) {
  const [c, i] = ACC_LOOK[a.kind] || ACC_LOOK.sonst; let sub = "";
  if (a.kind === "spar") { const d = accDelta(S(), a, ym); if (d) sub = fmS0(d) + " im " + long(ym); }
  if (a.kind === "depot") { const di = depotInfo(S(), a); sub = di.lastSnap ? fmS0(di.gain) + (di.gain >= 0 ? " Gewinn" : " Verlust") : ""; }
  return `<button class="ha" data-go="wealth"><span class="ci ${c}">${icon(i, 22)}</span><span><b>${esc(a.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span><b class="num">${esc(fm0(balance(S(), a)))}</b></button>`;
}
function closingCard() {
  const S_ = S(), t = today(), cm = t.slice(0, 7), pm = shift(cm, -1);
  if (ui.month !== cm || +t.slice(8) > 15 || S_.closed[pm] || S_.dismiss.close === t) return "";
  const depots = S_.accounts.filter(a => a.kind === "depot"), list = inMonth(S_, pm);
  if (!list.length && !depots.length) return "";
  const s = sums(list), pp = sums(inMonth(S_, shift(pm, -1))), bs = budgetSummary(S_, pm), sp = spentBy(S_, pm);
  const top = Object.keys(sp).sort((a, b) => sp[b] - sp[a])[0], ok = bs.cats.filter(c => c.spent <= c.avail).length;
  return `<section class="card close" id="closeCard"><div class="r2"><b>Rückblick ${esc(mName(pm, { month: "long" }))}</b><button class="link sm" id="clLater">Später</button></div>
    <div class="big num">${esc(fmS(s.s))}</div>
    <p class="hint" style="margin:0">Sparquote ${s.i ? Math.round(s.s / s.i * 100) : 0} %${pp.i ? " · Vormonat " + Math.round(pp.s / pp.i * 100) + " %" : ""}</p>
    ${bs.cats.length ? `<div class="li3">${catIcon("Sparen", 26)}<span>${ok} von ${bs.cats.length} Budgets eingehalten</span></div>` : ""}
    ${top ? `<div class="li3">${catIcon(top, 26)}<span>Größter Posten: ${esc(top)} ${esc(fm(sp[top]))}</span></div>` : ""}
    ${depots.map(a => `<label class="field"><span>${esc(a.name)} – Wert zum ${esc(monthEnd(pm).slice(8))}.${esc(pm.slice(5))}.</span><input inputmode="decimal" data-dep="${esc(a.id)}" placeholder="${esc(fm(balance(S_, a)))}"></label>`).join("")}
    <button class="btn dark block" id="clGo">${depots.length ? "Speichern und Monat abschließen" : "Monat abschließen"}</button></section>`;
}
// Höchstens ein Hinweis auf einmal, der wichtigste zuerst.
function hintHTML() {
  const S_ = S(), t = today(), cm = t.slice(0, 7), pm = shift(cm, -1);
  const days = S_.lastBackup ? Math.floor((Date.now() - S_.lastBackup) / 864e5) : null;
  if (S_.entries.length >= 10 && (days === null || days > 30)) return `<div class="banner"><span>Letzte Sicherung: ${days === null ? "noch nie" : "vor " + days + " Tagen"}</span><button data-go="backup">Sichern</button></div>`;
  const open = S_.entries.filter(e => e.open).length;
  if (open) return `<div class="banner"><span><b>${open}</b> Buchung${open > 1 ? "en" : ""} ohne Kategorie</span><button id="goOpen">Zuordnen</button></div>`;
  if (ui.month !== cm) return "";
  const over = budgetSummary(S_, cm).cats.filter(c => c.spent > c.avail);
  if (over.length) return `<div class="banner"><span>${over.length > 1 ? `${over.length} Budgets sind überzogen` : `${esc(over[0].cat)}: ${esc(fm0(over[0].spent - over[0].avail))} über dem Budget`}</span><button data-go="budget">Ansehen</button></div>`;
  const depots = S_.accounts.filter(a => a.kind === "depot");
  if (+t.slice(8) > 15 && depots.some(a => a.startDate || a.snaps.length) && !depots.every(a => a.snaps.some(s => s.d.slice(0, 7) >= pm))) return `<div class="banner soft"><span>Depotwert für ${esc(long(pm))} fehlt</span><button data-go="wealth">Eintragen</button></div>`;
  const any = S_.entries.some(e => new Date(e.created).toDateString() === new Date().toDateString());
  return new Date().getHours() >= 18 && S_.dismiss.evening !== t && !any ? `<div class="banner soft"><span>Heute schon etwas ausgegeben?</span><button id="evAdd">Eintragen</button><button class="x" id="evX" aria-label="Für heute ausblenden">✕</button></div>` : "";
}
function render_(el) {
  const S_ = S(), ym = ui.month, now = ym === today().slice(0, 7);
  const recent = inMonth(S_, ym).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).slice(0, 3);
  el.innerHTML = `${heroHTML(ym)}${closingCard()}${hintHTML()}
    <section class="sec"><div class="sh"><h2>Konten${now ? "" : " heute"}</h2><button data-go="wealth" class="num">${esc(fm0(netWorth(S_)))} gesamt</button></div>
      <div>${S_.accounts.map(a => accRow(a, ym)).join("")}</div></section>
    ${!S_.entries.length ? `<div class="sec empty"><b>Los geht’s</b>Trag deine erste Buchung über das Plus ein oder importiere einen Kontoauszug.<div class="r2c"><button class="btn pri" id="eAdd">Buchung</button><button class="btn" data-go="import">Import</button></div></div>` : `
    <section class="sec"><div class="sh"><h2>Zuletzt</h2><button id="goList">Alle Buchungen</button></div>
    ${recent.length ? `<div class="rows plain">${recent.map(e => rowHTML(e, true)).join("")}</div>` : `<p class="empty">Keine Buchungen in ${esc(mName(ym))}.</p>`}</section>`}`;
  el.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));
  $("#goOpen")?.addEventListener("click", () => { ui.filter = "open"; ui.q = ""; ui.day = null; go("list"); });
  $("#goList")?.addEventListener("click", () => { ui.filter = "all"; ui.day = null; go("list"); });
  $("#eAdd")?.addEventListener("click", () => openNew());
  $("#evAdd")?.addEventListener("click", () => openNew());
  $("#evX")?.addEventListener("click", () => { S_.dismiss.evening = today(); save(); keep(render); });
  $("#clLater")?.addEventListener("click", () => { S_.dismiss.close = today(); save(); keep(render); });
  $("#clGo")?.addEventListener("click", () => {
    const pmm = shift(today().slice(0, 7), -1), d = monthEnd(pmm);
    for (const inp of el.querySelectorAll("[data-dep]")) {
      if (!inp.value.trim()) continue; const v = parseSigned(inp.value); if (v === null) return toast("Ungültiger Depotwert");
      const a = S_.accounts.find(x => x.id === inp.dataset.dep); a.snaps = a.snaps.filter(s => s.d !== d); a.snaps.push({ d, v });
    }
    S_.closed[pmm] = true; save(); keep(render); toast(mName(pmm, { month: "long" }) + " abgeschlossen");
  });
  wireRows(el);
}
registerView("home", { render: render_, month: true });
