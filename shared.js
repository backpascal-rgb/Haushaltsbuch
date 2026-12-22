// Gemeinsame Bausteine: Kategorie-Symbol, Buchungszeile mit Wischgesten.
import { esc, fm, dShort } from "./util.js";
import { icon } from "./icons.js";
import { app, meta } from "./store.js";
import { TR, SPLIT } from "./defaults.js";
import { openDetail, openEdit, deleteEntry } from "./entry.js";

export function catIcon(cat, size = 36) {
  const m = meta(cat);
  return `<span class="ci c${m.c}" style="width:${size}px;height:${size}px">${icon(m.i, Math.round(size * 0.55), 2)}</span>`;
}
export const accName = id => (app.S.accounts.find(a => a.id === id) || {}).name || "Anderes Konto";
export function entryTitle(e) { return e.type === "tr" ? TR : e.cat; }
// In Listen steht oben, WO das Geld hinging (Händler oder Notiz), die Kategorie darunter.
export const rowTitle = e => (e.type === "tr" ? TR : (e.payee || e.memo || "").split("//")[0].trim() || e.cat);
export function entrySub(e, withDate) {
  const multi = app.S.accounts.filter(a => a.kind !== "depot").length > 1;
  const t = rowTitle(e), cat = e.splits && e.splits.length ? e.splits.map(s => s.cat).join(", ") : e.cat;
  let sub = [t === e.cat && !(e.splits && e.splits.length) ? "" : cat, e.memo && e.memo !== t && e.memo !== e.payee ? e.memo : ""].filter(Boolean).join(" · ");
  if (e.type === "tr") sub = accName(e.acc) + " → " + (e.to ? accName(e.to) : "Anderes Konto") + (e.memo ? " · " + e.memo : "");
  else if (multi) sub = (sub ? sub + " · " : "") + accName(e.acc);
  if (withDate) sub = dShort(e.date) + (sub ? " · " + sub : "");
  return sub;
}
export function amountHTML(e) {
  const cls = e.type === "tr" ? "tr" : e.type === "in" ? "in" : "";
  return `<span class="amt num ${cls}">${e.type === "in" ? "+" : e.type === "out" ? "−" : ""}${esc(fm(e.amount))}</span>`;
}
export function rowHTML(e, withDate) {
  const c = e.type === "tr" ? TR : e.splits && e.splits.length ? SPLIT : e.cat;
  return `<div class="sw" data-id="${esc(e.id)}"><div class="swbg"><span class="swe">${icon("edit", 20)}Ändern</span><button class="swd" tabindex="-1">Löschen${icon("trash", 20)}</button></div>
    <div class="row" role="button" tabindex="0" aria-label="${esc(rowTitle(e))} ${esc(fm(e.amount))}">${catIcon(c)}<span class="rt"><b><span class="nm">${esc(rowTitle(e))}</span>${e.open ? '<span class="tag open">offen</span>' : ""}${e.fix ? '<span class="tag">fix</span>' : ""}</b><small>${esc(entrySub(e, withDate))}</small></span>${amountHTML(e)}</div></div>`;
}

// Wischen: nach links = löschen (ganz durch oder Knopf), nach rechts = bearbeiten. Tippen = Detailansicht.
let openRow = null;
function closeOpen(except) { if (openRow && openRow !== except) { openRow.querySelector(".row").style.transform = ""; openRow.classList.remove("open", "l", "r"); openRow = null; } }
document.addEventListener("pointerdown", e => { if (openRow && !openRow.contains(e.target)) closeOpen(); }, true);
export function wireRows(root) {
  root.querySelectorAll(".sw").forEach(sw => {
    const row = sw.querySelector(".row"), id = sw.dataset.id;
    let x0 = 0, y0 = 0, dx = 0, mode = null, pid = null, moved = false;
    const set = (x, anim) => { row.style.transition = anim ? "" : "none"; row.style.transform = x ? `translateX(${x}px)` : ""; sw.classList.toggle("l", x < 0); sw.classList.toggle("r", x > 0); };
    row.addEventListener("pointerdown", e => { if (e.button > 0) return; x0 = e.clientX; y0 = e.clientY; dx = 0; mode = null; moved = false; pid = e.pointerId; closeOpen(sw); });
    row.addEventListener("pointermove", e => {
      if (e.pointerId !== pid) return;
      const ddx = e.clientX - x0, ddy = e.clientY - y0;
      if (!mode) { if (Math.abs(ddx) > 10 && Math.abs(ddx) > Math.abs(ddy) * 1.3) { mode = "h"; try { row.setPointerCapture(pid); } catch (_) { } } else if (Math.abs(ddy) > 10) mode = "v"; }
      if (mode !== "h") return;
      moved = true; e.preventDefault();
      const base = sw.classList.contains("open") ? -96 : 0;
      dx = Math.max(-220, Math.min(150, ddx + base));
      set(dx);
    });
    const end = e => {
      if (e.pointerId !== pid) return; pid = null;
      if (mode !== "h") return;
      if (dx < -150) { row.style.transition = ""; row.style.transform = "translateX(-110%)"; setTimeout(() => deleteEntry(id), 160); openRow = null; }
      else if (dx < -50) { set(-96, true); sw.classList.add("open"); openRow = sw; }
      else if (dx > 80) { set(0, true); sw.classList.remove("open"); openEdit(id); }
      else { set(0, true); sw.classList.remove("open"); if (openRow === sw) openRow = null; }
    };
    row.addEventListener("pointerup", end); row.addEventListener("pointercancel", end);
    row.addEventListener("click", () => { if (moved) { moved = false; return; } if (sw.classList.contains("open")) { closeOpen(); return; } openDetail(id); });
    row.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(id); } if (e.key === "Delete" || e.key === "Backspace") deleteEntry(id); });
    sw.querySelector(".swd").addEventListener("click", () => { openRow = null; deleteEntry(id); });
  });
}
