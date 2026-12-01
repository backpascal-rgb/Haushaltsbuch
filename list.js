// Buchungen: Suche, Filter, Kalender-Heatmap, Fixkosten übernehmen, Liste nach Tagen.
import { $, esc, fm, fmS, shift, mName, dName, lastDay, pad, centsToInput, newId } from "./util.js";
import { app, save } from "./store.js";
import { inMonth, sums, dayTotals } from "./calc.js";
import { ui, render, toast, registerView } from "./ui.js";
import { rowHTML, wireRows, accName } from "./shared.js";

const S = () => app.S;
function heatmap(ym) {
  const tot = dayTotals(S(), ym), max = Math.max(1, ...Object.values(tot));
  const [y, m] = ym.split("-").map(Number), first = (new Date(y, m - 1, 1).getDay() + 6) % 7, n = lastDay(ym);
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(`<span></span>`);
  for (let d = 1; d <= n; d++) {
    const ds = ym + "-" + pad(d), v = tot[ds] || 0, lvl = v ? Math.min(4, 1 + Math.floor(v / max * 3.999)) : 0;
    cells.push(`<button class="hd h${lvl}${ui.day === ds ? " sel" : ""}" data-day="${ds}" aria-label="${esc(dName(ds))}: ${esc(fm(v))}">${d}</button>`);
  }
  return `<div class="heat"><div class="hw">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(d => `<span>${d}</span>`).join("")}</div><div class="hg">${cells.join("")}</div></div>`;
}
function render_(el) {
  const F = [["all", "Alle"], ["out", "Ausgaben"], ["in", "Einnahmen"], ["tr", "Umbuchungen"], ["open", "Ohne Kategorie"], ["fix", "Fixkosten"]];
  const prevFix = inMonth(S(), shift(ui.month, -1)).filter(e => e.fix), have = new Set(inMonth(S(), ui.month).map(e => e.src).filter(Boolean));
  const carryN = prevFix.filter(e => !have.has(e.src || e.id)).length;
  el.innerHTML = `<input type="search" id="q" placeholder="Suchen in allen Monaten" value="${esc(ui.q)}" aria-label="Buchungen durchsuchen">
    <div class="chips" style="margin-top:12px">${F.map(([k, l]) => `<button class="chip${ui.filter === k ? " on" : ""}" data-f="${k}">${l}</button>`).join("")}</div>
    <div id="heatBox">${ui.q ? "" : heatmap(ui.month)}</div>
    ${carryN ? `<div class="banner"><span>${carryN} Fixkosten aus ${esc(mName(shift(ui.month, -1), { month: "long" }))} übernehmen?</span><button id="carry">Übernehmen</button></div>` : ""}
    <div id="lres"></div>`;
  const draw = () => {
    const q = ui.q.trim().toLowerCase(), f = ui.filter;
    let list = q ? S().entries : ui.day ? S().entries.filter(e => e.date === ui.day) : inMonth(S(), ui.month);
    list = list.filter(e => (f === "all" || (f === "open" ? e.open : f === "fix" ? e.fix : e.type === f)) &&
      (!q || [e.cat, e.memo, e.payee, e.text, accName(e.acc), (e.splits || []).map(s => s.cat).join(" "), centsToInput(e.amount)].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
    const R = $("#lres");
    const dayHead = ui.day && !q ? `<div class="r2" style="margin-top:14px"><b>${esc(dName(ui.day, { weekday: "long", day: "numeric", month: "long" }))}</b><button class="link sm" id="allDays">Alle Tage</button></div>` : "";
    if (!list.length) { R.innerHTML = dayHead + `<p class="empty" style="margin-top:14px">${q ? "Keine Treffer." : ui.day ? "An diesem Tag nichts gebucht." : "Keine Buchungen in " + esc(mName(ui.month)) + "."}</p>`; }
    else {
      const groups = []; for (const e of list) { const g = groups[groups.length - 1]; if (g && g.d === e.date) g.l.push(e); else groups.push({ d: e.date, l: [e] }); }
      R.innerHTML = dayHead + groups.slice(0, 150).map(g => { const s = sums(g.l).s;
        return `<div class="day"><span>${esc(dName(g.d))}${q ? " " + g.d.slice(0, 4) : ""}</span><span class="num">${s ? esc(fmS(s)) : ""}</span></div><div class="rows">${g.l.map(e => rowHTML(e)).join("")}</div>`; }).join("")
        + (groups.length > 150 ? `<p class="hint">Es werden die neuesten 150 Tage angezeigt. Grenze die Suche ein.</p>` : "");
      wireRows(R);
    }
    $("#allDays")?.addEventListener("click", () => { ui.day = null; render(); });
  };
  $("#q").addEventListener("input", e => { ui.q = e.target.value; $("#heatBox").innerHTML = ui.q ? "" : heatmap(ui.month); wireHeat(); draw(); });
  el.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { ui.filter = b.dataset.f; el.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("on", x === b)); draw(); }));
  const wireHeat = () => el.querySelectorAll("[data-day]").forEach(b => b.addEventListener("click", () => { ui.day = ui.day === b.dataset.day ? null : b.dataset.day; el.querySelectorAll("[data-day]").forEach(x => x.classList.toggle("sel", x.dataset.day === ui.day)); draw(); }));
  wireHeat();
  $("#carry")?.addEventListener("click", () => {
    const last = lastDay(ui.month); let n = 0;
    for (const e of prevFix) { if (have.has(e.src || e.id)) continue; const day = Math.min(+e.date.slice(8), last);
      S().entries.push({ ...e, id: newId(), imp: false, open: false, date: ui.month + "-" + pad(day), created: Date.now(), src: e.src || e.id }); n++; }
    save(); render(); toast(n + " Fixkosten übernommen");
  });
  draw();
}
registerView("list", { render: render_, month: true });
