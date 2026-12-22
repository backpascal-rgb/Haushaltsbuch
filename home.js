// Übersicht: Kachel-Karussell, Hinweise, Monatsabschluss, Kategorien, Verlauf, letzte Buchungen.
import { $, esc, fm, fm0, fmS, fmS0, shift, mName, today, monthEnd, parseSigned } from "./util.js";
import { app, save } from "./store.js";
import { TR } from "./defaults.js";
import { inMonth, sums, spentBy, budgetSummary, freeToday, netWorthSeries, balance, accDelta, depotInfo, balanceSheet, firstDate, monthsWithData } from "./calc.js";
import { ui, render, go, toast, registerView, keep } from "./ui.js";
import { rowHTML, wireRows, catIcon } from "./shared.js";
import { openNew } from "./entry.js";

const S = () => app.S;
export function spark(vals, cls = "") {
  if (vals.length < 2) return "";
  const min = Math.min(...vals), max = Math.max(...vals), r = max - min || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 100).toFixed(1)},${(28 - (v - min) / r * 24).toFixed(1)}`).join(" ");
  return `<svg class="spark ${cls}" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" vector-effect="non-scaling-stroke"/></svg>`;
}
export function catBars(ym, limit) {
  const by = spentBy(S(), ym), bs = budgetSummary(S(), ym), av = Object.fromEntries(bs.cats.map(c => [c.cat, c.avail]));
  let names = Object.keys(by).sort((a, b) => by[b] - by[a]); if (limit) names = names.slice(0, limit);
  if (!names.length) return `<p class="hint" style="margin:0">Noch keine Ausgaben in diesem Monat.</p>`;
  const max = Math.max(...names.map(n => Math.max(by[n], av[n] || 0)));
  return `<div class="bars">${names.map(n => { const v = by[n], bd = av[n] || 0, over = bd && v > bd, w = bd ? Math.min(100, v / bd * 100) : v / max * 100;
    return `<div class="bar">${catIcon(n, 30)}<div><div class="h"><span>${esc(n)}</span><span class="num${over ? " bad" : ""}">${esc(fm(v))}${bd ? " / " + esc(fm0(bd)) : ""}</span></div><div class="track"><i class="${over ? "over" : ""}" style="width:${w.toFixed(1)}%"></i></div></div></div>`; }).join("")}</div>`;
}
function trend(ym) {
  const f0 = (firstDate(S()) || ym).slice(0, 7);
  const d = [...Array(6)].map((_, k) => { const m = shift(ym, k - 5); return { m, ...sums(inMonth(S(), m)) }; }).filter(x => x.m >= f0 || x.m === ym);
  const max = Math.max(1, ...d.flatMap(x => [x.i, x.o]));
  return `<div class="trend">${d.map(x => `<div class="tr2${x.m === ym ? " cur" : ""}"><span>${esc(mName(x.m, { month: "short" }))}</span><span class="tb"><i class="ti" style="width:${(x.i / max * 100).toFixed(1)}%"></i><i class="to" style="width:${(x.o / max * 100).toFixed(1)}%"></i></span><span class="num ${x.s < 0 ? "bad" : ""}">${esc(fmS0(x.s))}</span></div>`).join("")}</div>
    <p class="legend"><span><i class="ti"></i>Einnahmen</span><span><i class="to"></i>Ausgaben</span><span>rechts: Saldo</span></p>`;
}
function tilesHTML(ym) {
  const S_ = S(), pm = shift(ym, -1), y = ym.slice(0, 4), isNow = ym === today().slice(0, 7);
  const cur = sums(inMonth(S_, ym)), prev = sums(inMonth(S_, pm));
  const yr = sums(S_.entries.filter(e => e.date.slice(0, 4) === y && e.date.slice(0, 7) <= ym)), nMon = monthsWithData(S_, ym);
  const bs = budgetSummary(S_, ym), T = [];
  if (isNow) { const f = freeToday(S_);
    T.push(f ? `<div class="tile sage"><span class="l">Heute noch frei</span><span class="v num${f.free < 0 ? " bad" : ""}">${esc(fm(f.free))}</span><span class="s"><span class="num">Budget-Rest ${esc(fm0(f.rest))}</span><span>${f.daysLeft} ${f.daysLeft === 1 ? "Tag" : "Tage"} übrig</span></span></div>`
      : `<button class="tile sage" data-go="budget"><span class="l">Heute noch frei</span><span class="v">–</span><span class="s"><span>Leg unter Budgets Monatsbudgets für variable Ausgaben fest (z. B. Lebensmittel), dann siehst du hier deinen Tagesrahmen.</span></span></button>`); }
  T.push(`<div class="tile"><span class="l">${esc(mName(ym))} · Saldo</span><span class="v num">${esc(fmS(cur.s))}</span><span class="s"><span class="num">Ein ${esc(fm(cur.i))}</span><span class="num">Aus ${esc(fm(cur.o))}</span>${bs.total ? `<span>${Math.round(bs.spent / bs.total * 100)} % vom Budget</span>` : ""}</span></div>`);
  T.push(`<div class="tile"><span class="l">Vormonat · ${esc(mName(pm))}</span><span class="v num">${esc(fmS(prev.s))}</span><span class="s"><span class="num">Ein ${esc(fm(prev.i))}</span><span class="num">Aus ${esc(fm(prev.o))}</span></span></div>`);
  const ser = netWorthSeries(S_, ym, 12), nw = ser[ser.length - 1].v, d12 = nw - ser[0].v;
  T.push(`<button class="tile lila" data-go="wealth"><span class="l">Gesamtvermögen</span><span class="v num">${esc(fm0(nw))}</span>${spark(ser.map(x => x.v))}<span class="s"><span class="num">${ser.length > 1 ? esc(fmS0(d12)) + " seit " + esc(mName(ser[0].ym, { month: "short", year: "numeric" })) : "Verlauf entsteht ab nächstem Monat"}</span></span></button>`);
  for (const a of S_.accounts.filter(a => a.kind === "spar")) { const d = accDelta(S_, a, ym);
    T.push(`<button class="tile rosa" data-go="wealth"><span class="l">${esc(a.name)}</span><span class="v num">${esc(fm(balance(S_, a)))}</span><span class="s"><span class="num">${esc(fmS(d))} in ${esc(mName(ym, { month: "long" }))}</span>${!a.startDate && !a.start ? "<span>Startsaldo unter Menü → Konten</span>" : ""}</span></button>`); }
  for (const a of S_.accounts.filter(a => a.kind === "depot")) { const di = depotInfo(S_, a);
    T.push(`<button class="tile blau" data-go="wealth"><span class="l">${esc(a.name)}</span><span class="v num">${esc(fm0(di.value))}</span><span class="s"><span class="num">eingezahlt ${esc(fm0(di.invested))}</span><span class="num">${di.gain >= 0 ? "Gewinn" : "Verlust"} ${esc(fmS0(di.gain))}</span><span>${di.lastSnap ? "Stand " + esc(di.lastSnap.d.slice(8) + "." + di.lastSnap.d.slice(5, 7) + ".") : "Noch kein Depotwert eingetragen"}</span></span></button>`); }
  T.push(`<div class="tile"><span class="l">Einnahmen ${esc(y)}</span><span class="v num">${esc(fm0(yr.i))}</span><span class="s"><span class="num">Ø ${esc(fm0(yr.i / nMon))} pro Monat</span></span></div>`);
  T.push(`<div class="tile"><span class="l">Ausgaben ${esc(y)}</span><span class="v num">${esc(fm0(yr.o))}</span><span class="s"><span class="num">Ø ${esc(fm0(yr.o / nMon))} pro Monat</span></span></div>`);
  const b = balanceSheet(S_);
  if (b) T.push(`<button class="tile" data-go="wealth"><span class="l">Gesamtbilanz seit ${esc(mName(b.from.slice(0, 7)))}</span><span class="v num">${esc(fmS0(b.s))}</span><span class="s"><span class="num">Sparquote ${Math.round(b.rate * 100)} %</span><span class="num">Vermögen ${esc(fmS0(b.nwNow - b.nwStart))}</span></span></button>`);
  return T;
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
function eveningHint() {
  const t = today(), h = new Date().getHours();
  if (ui.month !== t.slice(0, 7) || h < 18 || S().dismiss.evening === t) return "";
  const any = S().entries.some(e => new Date(e.created).toDateString() === new Date().toDateString());
  return any ? "" : `<div class="banner soft"><span>Heute schon etwas ausgegeben?</span><button id="evAdd">Eintragen</button><button class="x" id="evX" aria-label="Für heute ausblenden">✕</button></div>`;
}
function render_(el) {
  const S_ = S(), ym = ui.month, tiles = tilesHTML(ym);
  const open = S_.entries.filter(e => e.open).length;
  const days = S_.lastBackup ? Math.floor((Date.now() - S_.lastBackup) / 864e5) : null;
  const needBackup = S_.entries.length >= 10 && (days === null || days > 30);
  const pm = shift(today().slice(0, 7), -1), depotMissing = S_.accounts.some(a => a.kind === "depot" && (a.startDate || a.snaps.length)) && !S_.accounts.filter(a => a.kind === "depot").every(a => a.snaps.some(s => s.d.slice(0, 7) >= pm)) && +today().slice(8) > 15;
  const recent = inMonth(S_, ym).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).slice(0, 6);
  el.innerHTML = `<div class="tiles" id="tiles">${tiles.join("")}</div><div class="dots" id="dots">${tiles.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>
    ${closingCard()}${eveningHint()}
    ${open ? `<div class="banner"><span><b>${open}</b> Buchung${open > 1 ? "en" : ""} ohne Kategorie</span><button id="goOpen">Zuordnen</button></div>` : ""}
    ${depotMissing ? `<div class="banner lila"><span>Depotwert für ${esc(mName(pm, { month: "long" }))} fehlt</span><button data-go="wealth">Eintragen</button></div>` : ""}
    ${needBackup ? `<div class="banner"><span>Letzte Sicherung: ${days === null ? "noch nie" : "vor " + days + " Tagen"}</span><button data-go="backup">Sichern</button></div>` : ""}
    ${!S_.entries.length ? `<div class="sec empty"><b>Los geht’s</b>Trag deine erste Buchung über das Plus ein oder importiere einen Kontoauszug.<div class="r2c"><button class="btn pri" id="eAdd">Buchung</button><button class="btn" data-go="import">Import</button></div></div>` : `
    <section class="sec"><div class="sh"><h2>Ausgaben nach Kategorie</h2><button data-go="budget">Budgets</button></div><div class="card">${catBars(ym, 6)}</div></section>
    <section class="sec"><div class="sh"><h2>Letzte 6 Monate</h2></div><div class="card">${trend(ym)}</div></section>
    <section class="sec"><div class="sh"><h2>Letzte Buchungen</h2><button id="goList">Alle</button></div>
    ${recent.length ? `<div class="rows">${recent.map(e => rowHTML(e, true)).join("")}</div><p class="hint">Tippen für Details · nach rechts wischen zum Ändern · nach links zum Löschen</p>` : `<p class="empty">Keine Buchungen in ${esc(mName(ym))}.</p>`}</section>`}`;
  const tl = $("#tiles"), dots = [...el.querySelectorAll("#dots i")];
  tl.addEventListener("scroll", () => { const w = tl.firstElementChild.getBoundingClientRect().width + 12, i = Math.round(tl.scrollLeft / w); dots.forEach((d, k) => d.classList.toggle("on", k === i)); }, { passive: true });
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
