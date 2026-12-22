// Budgets: Ringe für den Monat, Monatsraster, Budget-Editor (Ausnahme, Übertrag), Rücklagen für Jahreskosten.
import { $, esc, fm, fm0, shift, mName, today, parseAmt, centsToInput, newId } from "./util.js";
import { icon } from "./icons.js";
import { app, save, allCats, meta } from "./store.js";
import { budgetSummary, budgetFor, spentBy, carry, reservesMonthly, inDaily, firstDate, freeToday } from "./calc.js";
import { ui, render, toast, registerView, openSheet, closeSheet, keep } from "./ui.js";
import { catIcon } from "./shared.js";

const S = () => app.S;
const C = 2 * Math.PI * 26;
function ring(c) {
  const r = c.avail > 0 ? c.spent / c.avail : 0, over = r > 1, warn = !over && r >= 0.8 && inDaily(S(), c.cat), m = meta(c.cat);
  return `<button class="ring c${m.c}" data-b="${esc(c.cat)}" aria-label="${esc(c.cat)}: ${esc(fm(c.spent))} von ${esc(fm(c.avail))}">
    <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true"><circle cx="32" cy="32" r="26" class="rbg"/><circle cx="32" cy="32" r="26" class="rfg${over ? " over" : warn ? " warn" : ""}" stroke-dasharray="${(Math.min(1, r) * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/>
    <text x="32" y="36" text-anchor="middle">${Math.round(r * 100)}%</text></svg>
    <b>${esc(c.cat)}</b><small class="${over ? "bad" : ""}">${over ? esc(fm0(c.spent - c.avail)) + " drüber" : esc(fm0(c.avail - c.spent)) + " frei"}</small></button>`;
}
function raster(ym) {
  const f0 = (firstDate(S()) || today()).slice(0, 7), cur = today().slice(0, 7);
  const months = [...Array(6)].map((_, k) => shift(ym, k - 5)).filter(m => m >= f0 || m === ym);
  const cats = new Set(); for (const m of months) for (const c of budgetSummary(S(), m).cats) cats.add(c.cat);
  if (!cats.size) return "";
  const rows = [...cats].map(cat => `<span class="rc"><span>${esc(cat)}</span></span>` + months.map(m => {
    const b = budgetFor(S(), m, cat) + carry(S(), m, cat), s = spentBy(S(), m)[cat] || 0;
    if (b <= 0 || m > cur) return `<span class="cell"></span>`;
    const r = s / b, cls = r > 1 ? "over" : m === cur ? "now" : "ok";
    return `<span class="cell ${cls}" title="${esc(mName(m))}: ${esc(fm(s))} von ${esc(fm(b))}">${Math.round(r * 100)}</span>`; }).join("")).join("");
  return `<section class="sec"><div class="sh"><h2>Monatsübersicht</h2><span class="hint" style="margin:0">% des Budgets</span></div>
    <div class="card"><div class="raster" style="grid-template-columns:minmax(0,2.4fr) repeat(${months.length},minmax(0,1fr))"><span></span>${months.map(m => `<span class="mh">${esc(mName(m, { month: "short" }).replace(".", ""))}</span>`).join("")}${rows}</div>
    <p class="legend"><span><i class="ok"></i>eingehalten</span><span><i class="over"></i>überschritten</span><span><i class="now"></i>läuft noch</span></p></div></section>`;
}
function editBudget(cat) {
  const ym = ui.month, base = S().budgets[cat] || 0, ov = (S().budgetOv[ym] || {})[cat], ro = S().rollover[cat];
  const P = openSheet(`<div class="shead"><h2>${catIcon(cat, 32)} ${esc(cat)}</h2><button class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
    <label class="field"><span>Monatsbudget (gilt jeden Monat)</span><input id="bB" inputmode="decimal" placeholder="kein Budget" value="${base ? centsToInput(base) : ""}"></label>
    <label class="field"><span>Abweichend nur für ${esc(mName(ym))}</span><input id="bO" inputmode="decimal" placeholder="wie oben" value="${ov !== undefined ? centsToInput(ov) : ""}"></label>
    <label class="chk"><input type="checkbox" id="bR"${ro ? " checked" : ""}> Rest in den nächsten Monat übertragen${ro ? ` (seit ${esc(mName(ro))}, aktuell ${esc(fm(carry(S(), ym, cat)))})` : ""}</label>
    <p class="hint" style="margin:0">Mit Übertrag wandert, was übrig bleibt, in den Folgemonat – Überziehungen werden abgezogen.</p>
    <label class="chk"><input type="checkbox" id="bD"${inDaily(S(), cat) ? " checked" : ""}> Zählt zum Tagesrahmen „Heute noch frei“</label>
    <p class="hint" style="margin:0">Für Fixkosten wie Miete ausschalten – sonst verzerren sie den Tagesrahmen.</p>
    <p class="err" id="bErr"></p><button class="btn pri block" id="bSave">Speichern</button>
    ${base || ov !== undefined ? `<button class="btn danger block" id="bDel">Budget entfernen</button>` : ""}`);
  P.querySelector("#bSave").addEventListener("click", () => {
    const b = P.querySelector("#bB").value.trim(), o = P.querySelector("#bO").value.trim();
    const bv = b ? parseAmt(b) : 0, ovv = o ? parseAmt(o) ?? (/^0+([,.]0*)?$/.test(o) ? 0 : null) : undefined;
    if (bv === null || ovv === null) return P.querySelector("#bErr").textContent = "Ungültiger Betrag.";
    if (bv) S().budgets[cat] = bv; else delete S().budgets[cat];
    S().budgetOv[ym] = S().budgetOv[ym] || {}; if (ovv !== undefined) S().budgetOv[ym][cat] = ovv; else delete S().budgetOv[ym][cat];
    S().daily[cat] = P.querySelector("#bD").checked;
    if (P.querySelector("#bR").checked) { if (!ro) S().rollover[cat] = ym; } else delete S().rollover[cat];
    save(); closeSheet(); keep(render);
  });
  P.querySelector("#bDel")?.addEventListener("click", () => { delete S().budgets[cat]; if (S().budgetOv[ym]) delete S().budgetOv[ym][cat]; delete S().rollover[cat]; save(); closeSheet(); keep(render); });
}
function editReserve(id) {
  const r = S().reserves.find(x => x.id === id) || { name: "", amount: 0, month: +today().slice(5, 7) };
  const P = openSheet(`<div class="shead"><h2>${id ? "Rücklage bearbeiten" : "Jährliche Kosten"}</h2><button class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
    <label class="field"><span>Was?</span><input id="rN" maxlength="40" value="${esc(r.name)}" placeholder="z. B. Kfz-Versicherung"></label>
    <div class="grid2"><label class="field"><span>Betrag pro Jahr</span><input id="rA" inputmode="decimal" value="${r.amount ? centsToInput(r.amount) : ""}" placeholder="0,00"></label>
    <label class="field"><span>Fällig im</span><select id="rM">${[...Array(12)].map((_, i) => `<option value="${i + 1}"${r.month === i + 1 ? " selected" : ""}>${esc(new Date(2026, i, 1).toLocaleDateString("de-DE", { month: "long" }))}</option>`).join("")}</select></label></div>
    <p class="err" id="rErr"></p><button class="btn pri block" id="rSave">Speichern</button>${id ? `<button class="btn danger block" id="rDel">Entfernen</button>` : ""}`);
  P.querySelector("#rSave").addEventListener("click", () => {
    const n = P.querySelector("#rN").value.trim(), a = parseAmt(P.querySelector("#rA").value);
    if (!n || !a) return P.querySelector("#rErr").textContent = "Bitte Name und Betrag angeben.";
    const x = { id: id || newId(), name: n, amount: a, month: +P.querySelector("#rM").value };
    S().reserves = S().reserves.filter(y => y.id !== x.id).concat(x); save(); closeSheet(); keep(render);
  });
  P.querySelector("#rDel")?.addEventListener("click", () => { S().reserves = S().reserves.filter(y => y.id !== id); save(); closeSheet(); keep(render); });
}
function addBudget() {
  const free = allCats("out").filter(c => !budgetFor(S(), ui.month, c));
  const P = openSheet(`<div class="shead"><h2>Budget festlegen</h2><button class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
    <div class="catgrid">${free.map(c => `<button type="button" class="cchip" data-nc="${esc(c)}">${catIcon(c, 24)}<span>${esc(c)}</span></button>`).join("")}</div>`);
  P.querySelectorAll("[data-nc]").forEach(b => b.addEventListener("click", () => editBudget(b.dataset.nc)));
}
function freeLine(ym) {
  const f = ym === today().slice(0, 7) ? freeToday(S()) : null; if (!f) return "";
  const next = f.daysLeft > 1 ? Math.max(0, Math.floor(f.rest / (f.daysLeft - 1))) : 0;
  return `<div class="free">${f.free < 0 ? `Heute <b class="num">${esc(fm(-f.free))}</b> über dem Tagesrahmen${next ? `, ab morgen ${esc(fm0(next))} pro Tag` : ""}` : `Heute noch frei: <b class="num">${esc(fm(f.free))}</b>`}</div>`;
}
function render_(el) {
  const ym = ui.month, bs = budgetSummary(S(), ym), resM = reservesMonthly(S());
  const unb = Object.entries(bs.byCat).filter(([c]) => !bs.cats.some(x => x.cat === c)).sort((a, b) => b[1] - a[1]);
  const mon = new Date().getMonth() + 1;
  el.innerHTML = `<div class="tile ${bs.total && bs.spent > bs.total ? "rosa" : "main"} solo"><span class="l">Budget ${esc(mName(ym))}</span>
      <span class="v num">${bs.total ? esc(fm(bs.total - bs.spent)) : "–"}</span>
      <span class="s">${bs.total ? `<span class="num">übrig von ${esc(fm0(bs.total))}</span><span>${Math.round(bs.spent / bs.total * 100)} % verbraucht</span>` : "<span>Noch keine Budgets. Tippe unten auf „Budget festlegen“.</span>"}</span>
      ${bs.total ? `<div class="track big"><i style="width:${Math.min(100, bs.spent / bs.total * 100).toFixed(1)}%"></i></div>` : ""}${freeLine(ym)}</div>
    ${bs.cats.length ? `<div class="rings">${bs.cats.map(ring).join("")}</div>` : ""}
    <button class="btn block" id="bAdd" style="margin-top:14px">${icon("plus", 20)} Budget festlegen</button>
    ${raster(ym)}
    ${unb.length ? `<section class="sec"><div class="sh"><h2>Ohne Budget</h2></div><div class="list">${unb.map(([c, v]) => `<button class="li2 tap" data-b="${esc(c)}">${catIcon(c, 28)}<span>${esc(c)}</span><b class="num">${esc(fm(v))}</b></button>`).join("")}</div></section>` : ""}
    <section class="sec"><div class="sh"><h2>Rücklagen für Jahreskosten</h2><button id="rAdd">Hinzufügen</button></div>
      ${S().reserves.length ? `<div class="card"><div class="r2"><span>Monatlich zurücklegen</span><b class="num">${esc(fm(resM))}</b></div></div>
      <div class="list" style="margin-top:10px">${S().reserves.slice().sort((a, b) => ((a.month - mon + 12) % 12) - ((b.month - mon + 12) % 12)).map(r => { const left = (r.month - mon + 12) % 12;
        return `<button class="li2 tap" data-r="${esc(r.id)}"><span class="ci c5" style="width:28px;height:28px">${icon("piggy", 16)}</span><span>${esc(r.name)}<br><small class="hint" style="margin:0">${esc(fm0(r.amount))} im ${esc(new Date(2026, r.month - 1, 1).toLocaleDateString("de-DE", { month: "long" }))}${left ? " · in " + left + (left === 1 ? " Monat" : " Monaten") : " · diesen Monat"}</small></span><span class="num" style="text-align:right">${esc(fm0(Math.round(r.amount / 12)))}<br><small class="hint" style="margin:0">/Monat</small></span></button>`; }).join("")}</div>
      <p class="hint">Leg den Monatsbetrag z. B. per Dauerauftrag aufs Tagesgeld. Dann ist das Geld da, wenn die Rechnung kommt.</p>`
      : `<p class="hint" style="margin-top:0">Versicherungen, Kfz-Steuer, Jahresabos: Trag sie hier ein, und die App rechnet aus, wie viel du monatlich dafür zurücklegen solltest.</p>`}</section>`;
  el.querySelectorAll("[data-b]").forEach(b => b.addEventListener("click", () => editBudget(b.dataset.b)));
  el.querySelectorAll("[data-r]").forEach(b => b.addEventListener("click", () => editReserve(b.dataset.r)));
  $("#bAdd").addEventListener("click", addBudget);
  $("#rAdd").addEventListener("click", () => editReserve(null));
}
registerView("budget", { render: render_, month: true });
