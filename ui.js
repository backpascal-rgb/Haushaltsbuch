// App-Rahmen: Ansichten, Navigation, Seitenmenü, Bottom-Sheet, Hinweise.
import { $, esc, mName, shift, today } from "./util.js";
import { icon } from "./icons.js";
import { app } from "./store.js";

export const ui = { view: "home", month: today().slice(0, 7), q: "", filter: "all", day: null, imp: null, editAcc: null, hiddenAt: 0 };
const views = {};
export function registerView(name, def) { views[name] = def; }

export function render() {
  if (!app.S) return;
  const v = views[ui.view] || views.home, t = $("#ttl");
  document.body.dataset.view = ui.view; paintBar();
  t.innerHTML = v.month
    ? `<button id="mPrev" aria-label="Vormonat">‹</button><span>${esc(mName(ui.month))}</span><button id="mNext" aria-label="Folgemonat">›</button>`
    : `<span>${esc(v.title || "")}</span>`;
  $("#mPrev")?.addEventListener("click", () => { ui.month = shift(ui.month, -1); ui.day = null; render(); });
  $("#mNext")?.addEventListener("click", () => { ui.month = shift(ui.month, 1); ui.day = null; render(); });
  document.querySelectorAll(".tabs [data-v]").forEach(b => { const on = b.dataset.v === ui.view; b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
  document.querySelectorAll(".panel [data-go]").forEach(b => b.classList.toggle("on", b.dataset.go === ui.view));
  v.render($("#view"));
}
// Farbe der iPhone-Statusleiste an den Kopf der Ansicht anpassen
export function paintBar() {
  const locked = $("#app").hidden, c = getComputedStyle(document.documentElement).getPropertyValue(!locked && ui.view === "home" ? "--hero" : "--bg").trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = c; });
}
export function go(v) { ui.view = v; if (v !== "import") ui.imp = null; closeDrawer(); render(); window.scrollTo(0, 0); }
export function keep(fn) { const y = window.scrollY; fn(); window.scrollTo(0, y); }

/* Hinweis unten */
let tt = 0, undoFn = null;
export function toast(msg, undo) {
  $("#tmsg").textContent = msg; undoFn = undo || null; $("#tbtn").hidden = !undo;
  $("#toast").classList.add("show"); clearTimeout(tt);
  tt = setTimeout(() => $("#toast").classList.remove("show"), undo ? 6000 : 3000);
}
export function initToast() { $("#tbtn").addEventListener("click", () => { if (undoFn) undoFn(); undoFn = null; $("#toast").classList.remove("show"); }); }

/* Bottom-Sheet */
let onSheetClose = null;
export function openSheet(html, onClose) {
  const P = $("#sheetPanel");
  P.innerHTML = `<div class="grab"></div>` + html;
  $("#sheet").hidden = false; onSheetClose = onClose || null; P.scrollTop = 0;
  return P;
}
export function closeSheet() { if ($("#sheet").hidden) return; $("#sheet").hidden = true; $("#sheetPanel").innerHTML = ""; const f = onSheetClose; onSheetClose = null; if (f) f(); }
export const sheetOpen = () => !$("#sheet").hidden;

/* Seitenmenü */
export function openDrawer() { $("#drawer").hidden = false; $("#menuBtn").setAttribute("aria-expanded", "true"); $("#drawer .panel button").focus(); }
export function closeDrawer() { $("#drawer").hidden = true; $("#menuBtn").setAttribute("aria-expanded", "false"); }

export function paintIcons(root) {
  root.querySelectorAll("[data-i]").forEach(el => { if (!el.firstChild) { const big = el.closest(".plus"); el.innerHTML = icon(el.dataset.i, big ? 28 : 24, big ? 2.4 : 2); } });
}
