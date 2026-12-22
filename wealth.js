// Vermögen & Bilanz: Gesamtvermögen mit Verlauf, Kontostände, Depotwerte, Gesamtbilanz.
import { $, esc, fm, fm0, fmS0, mName, today, monthEnd, shift, parseSigned, centsToInput } from "./util.js";
import { icon } from "./icons.js";
import { app, save } from "./store.js";
import { ACC_KINDS } from "./defaults.js";
import { netWorthSeries, balance, depotInfo, balanceSheet, sums, inMonth, firstDate, monthsWithData } from "./calc.js";
import { ui, render, toast, registerView, openSheet, closeSheet, keep, go } from "./ui.js";

const S = () => app.S;
const KCLS = { spar: "c7", depot: "c1", giro: "c3", kredit: "c8", bar: "c10", sonst: "c12" };
function trend(ym) {
  const f0 = (firstDate(S()) || ym).slice(0, 7);
  const d = [...Array(6)].map((_, k) => { const m = shift(ym, k - 5); return { m, ...sums(inMonth(S(), m)) }; }).filter(x => x.m >= f0 || x.m === ym);
  const max = Math.max(1, ...d.flatMap(x => [x.i, x.o]));
  return `<div class="trend">${d.map(x => `<div class="tr2${x.m === ym ? " cur" : ""}"><span>${esc(mName(x.m, { month: "short" }))}</span><span class="tb"><i class="ti" style="width:${(x.i / max * 100).toFixed(1)}%"></i><i class="to" style="width:${(x.o / max * 100).toFixed(1)}%"></i></span><span class="num ${x.s < 0 ? "bad" : ""}">${esc(fmS0(x.s))}</span></div>`).join("")}</div>
    <p class="legend"><span><i class="ti"></i>Einnahmen</span><span><i class="to"></i>Ausgaben</span><span>rechts: Saldo</span></p>`;
}
function yearCard(ym) {
  const y = ym.slice(0, 4), t = sums(S().entries.filter(e => e.date.slice(0, 4) === y && e.date.slice(0, 7) <= ym)), n = monthsWithData(S(), ym);
  const line = (l, v) => `<div class="kv2"><span>${l}</span><span class="num"><b>${esc(fm0(v))}</b> · Ø ${esc(fm0(v / n))} im Monat</span></div>`;
  return `<div class="card stack">${line("Einnahmen", t.i)}${line("Ausgaben", t.o)}</div>`;
}
function chart(ser) {
  const v = ser.map(x => x.v), min = Math.min(...v), max = Math.max(...v), r = max - min || 1;
  const pts = v.map((y, i) => [i / (v.length - 1) * 300, 108 - (y - min) / r * 96]);
  const line = pts.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  return `<svg class="wchart" viewBox="0 0 300 120" preserveAspectRatio="none" aria-label="Vermögensverlauf"><polygon points="0,120 ${line} 300,120" class="area"/><polyline points="${line}" vector-effect="non-scaling-stroke"/></svg>
    <div class="wx"><span>${esc(mName(ser[0].ym, { month: "short", year: "2-digit" }))}</span>${ser.length > 2 ? `<span>${esc(mName(ser[Math.floor(ser.length / 2)].ym, { month: "short", year: "2-digit" }))}</span>` : ""}<span>${esc(mName(ser[ser.length - 1].ym, { month: "short", year: "2-digit" }))}</span></div>`;
}
function depotSheet(id) {
  const a = S().accounts.find(x => x.id === id), d0 = +today().slice(8) <= 15 ? monthEnd(shift(today().slice(0, 7), -1)) : today();
  const snaps = a.snaps.slice().sort((x, y) => y.d.localeCompare(x.d));
  const P = openSheet(`<div class="shead"><h2>${esc(a.name)}: Wert eintragen</h2><button class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
    <div class="grid2"><label class="field"><span>Stand vom</span><input type="date" id="sD" value="${d0}"></label><label class="field"><span>Depotwert €</span><input id="sV" inputmode="decimal" placeholder="${esc(centsToInput(balance(S(), a)))}"></label></div>
    <p class="hint" style="margin:0">Den Wert findest du in der App deiner Bank oder deines Brokers. Käufe per Sparplan trägst du als Umbuchung ins Depot ein – so trennt die App Einzahlungen und Kursgewinn.</p>
    <p class="err" id="sErr"></p><button class="btn pri block" id="sSave">Speichern</button>
    ${snaps.length ? `<div class="list">${snaps.slice(0, 24).map(s => `<div class="li2"><span>${esc(s.d.slice(8))}.${esc(s.d.slice(5, 7))}.${esc(s.d.slice(0, 4))}</span><b class="num">${esc(fm(s.v))}</b><button class="x" data-del="${esc(s.d)}">Löschen</button></div>`).join("")}</div>` : ""}`);
  P.querySelector("#sSave").addEventListener("click", () => {
    const d = P.querySelector("#sD").value, v = parseSigned(P.querySelector("#sV").value);
    if (!d || v === null || !P.querySelector("#sV").value.trim()) return P.querySelector("#sErr").textContent = "Bitte Datum und Wert angeben.";
    a.snaps = a.snaps.filter(s => s.d !== d); a.snaps.push({ d, v });
    if (d === monthEnd(d.slice(0, 7))) S().closed[d.slice(0, 7)] = true;
    save(); closeSheet(); keep(render); toast("Depotwert gespeichert");
  });
  P.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => { a.snaps = a.snaps.filter(s => s.d !== b.dataset.del); save(); depotSheet(id); keep(render); }));
}
function render_(el) {
  const ym = today().slice(0, 7), ser = netWorthSeries(S(), ym, 12), nw = ser[ser.length - 1].v, b = balanceSheet(S());
  el.innerHTML = `<div class="tile main solo"><span class="l">Gesamtvermögen heute</span><span class="v num">${esc(fm(nw))}</span>
      <span class="s"><span class="num">${ser.length > 1 ? esc(fmS0(nw - ser[0].v)) + " seit Ende " + esc(mName(ser[0].ym)) : "Der Verlauf entsteht ab dem nächsten Monat."}</span></span>${ser.length > 1 ? chart(ser) : ""}</div>
    <section class="sec"><div class="sh"><h2>Konten</h2><button id="goAcc">Bearbeiten</button></div><div class="list">
    ${S().accounts.map(a => { const di = a.kind === "depot" ? depotInfo(S(), a) : null;
      return `<div class="acc2"><span class="ci ${KCLS[a.kind] || "c12"}" style="width:36px;height:36px">${icon(a.kind === "depot" ? "chart" : a.kind === "spar" ? "piggy" : a.kind === "kredit" ? "wallet" : a.kind === "bar" ? "cash" : "bank", 20)}</span>
        <span><b>${esc(a.name)}</b><br><small class="hint" style="margin:0">${esc(ACC_KINDS[a.kind] || "")}${di ? ` · eingezahlt ${esc(fm0(di.invested))} · ${di.gain >= 0 ? "Gewinn" : "Verlust"} ${esc(fmS0(di.gain))}` : ""}</small></span>
        <b class="num">${esc(fm(balance(S(), a)))}</b>${di ? `<button class="btn sm2" data-dep="${esc(a.id)}">Wert eintragen</button>` : ""}</div>`; }).join("")}</div></section>
    ${b ? `<section class="sec"><div class="sh"><h2>Letzte 6 Monate</h2></div><div class="card">${trend(ym)}</div></section>
    <section class="sec"><div class="sh"><h2>Jahr ${esc(ym.slice(0, 4))}</h2></div>${yearCard(ym)}</section>` : ""}
    <section class="sec"><div class="sh"><h2>Gesamtbilanz</h2></div>
    ${b ? `<div class="card stack"><p class="hint" style="margin:0">Seit deiner ersten Buchung am ${esc(b.from.slice(8))}.${esc(b.from.slice(5, 7))}.${esc(b.from.slice(0, 4))}</p>
      <div class="kv2"><span>Einnahmen</span><b class="num">${esc(fm(b.i))}</b></div><div class="kv2"><span>Ausgaben</span><b class="num">${esc(fm(b.o))}</b></div>
      <div class="kv2 strong"><span>Saldo</span><b class="num">${esc(fm(b.s))}</b></div><div class="kv2"><span>Sparquote</span><b class="num">${Math.round(b.rate * 100)} %</b></div>
      <div class="kv2"><span>Vermögen damals → heute</span><b class="num">${esc(fm0(b.nwStart))} → ${esc(fm0(b.nwNow))}</b></div>
      ${S().accounts.filter(a => a.kind === "depot").map(a => { const di = depotInfo(S(), a); return `<div class="kv2"><span>Kursgewinn ${esc(a.name)}</span><b class="num">${esc(fmS0(di.gain))}</b></div>`; }).join("")}</div>`
      : `<p class="empty">Sobald du Buchungen erfasst hast, siehst du hier die Bilanz seit Beginn.</p>`}</section>
    <p class="hint">Vermögen = Summe aller Konten. Ein Depot zählt mit dem zuletzt eingetragenen Wert plus späteren Einzahlungen.</p>`;
  $("#goAcc").addEventListener("click", () => go("accounts"));
  el.querySelectorAll("[data-dep]").forEach(b => b.addEventListener("click", () => depotSheet(b.dataset.dep)));
}
registerView("wealth", { render: render_, title: "Vermögen & Bilanz" });
export { depotSheet };
