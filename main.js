// Einstiegspunkt: Module laden, Rahmen verdrahten, Service Worker & Updates, automatische Sperre.
import { $ } from "./util.js";
import { app, flush } from "./store.js";
import { kvGet, kvPut } from "./db.js";
import { ui, render, go, toast, initToast, closeSheet, sheetOpen, openDrawer, closeDrawer, paintIcons } from "./ui.js";
import { icon } from "./icons.js";
import { showLock, lock, initRestoreState } from "./lock.js";
import { openNew } from "./entry.js";
import "./home.js"; import "./list.js"; import "./importview.js"; import "./budget.js"; import "./wealth.js"; import "./settings.js";

const AUTOLOCK_MS = 5 * 60 * 1000;
app.onSaveError = () => toast("Speichern fehlgeschlagen. Ist der Gerätespeicher voll?");

initToast();
paintIcons(document);
$("#lockBtn").innerHTML = icon("lock");
$("#lockBtn").addEventListener("click", lock);
document.querySelectorAll(".tabs [data-v]").forEach(b => b.addEventListener("click", () => { if (b.dataset.v === "list") ui.day = null; go(b.dataset.v); }));
$("#plusBtn").addEventListener("click", () => openNew());
$("#menuBtn").addEventListener("click", openDrawer);
$("#drawer").addEventListener("click", e => {
  if (e.target.closest("[data-close]")) return closeDrawer();
  const b = e.target.closest("[data-go]"); if (b) return go(b.dataset.go);
  if (e.target.closest("[data-lock]")) { closeDrawer(); lock(); }
});
$("#sheet").addEventListener("click", e => { if (e.target.closest("[data-close]")) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (sheetOpen()) closeSheet(); else if (!$("#drawer").hidden) closeDrawer(); } });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { ui.hiddenAt = Date.now(); flush(); }
  else if (app.KEY && ui.hiddenAt && Date.now() - ui.hiddenAt > AUTOLOCK_MS) lock();
  else if (app.KEY) render();
});
window.addEventListener("pagehide", () => flush());

/* Updates: neue Version wird erst nach Bestätigung aktiv; vorher wird der aktuelle Stand intern gesichert. */
function showUpdate(reg) {
  const U = $("#upd"); U.hidden = false;
  $("#updGo").onclick = async () => {
    $("#updGo").disabled = true; $("#updGo").textContent = "Aktualisiere …";
    try { if (app.KEY) await flush(); const d = await kvGet("data"); if (d) await kvPut("data_prev", d); } catch (e) { }
    if (reg.waiting) reg.waiting.postMessage("SKIP_WAITING"); else location.reload();
  };
}
function initSW() {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
  navigator.serviceWorker.register("./sw.js").then(reg => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
    reg.addEventListener("updatefound", () => { const w = reg.installing; w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) showUpdate(reg); }); });
    setInterval(() => reg.update().catch(() => { }), 60 * 60 * 1000);
  }).catch(() => { });
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloading) return; reloading = true; location.reload(); });
}

(async () => {
  if (!window.crypto || !crypto.subtle || !window.indexedDB) {
    document.body.innerHTML = '<p style="padding:40px 24px;font:17px -apple-system,system-ui">Dieser Browser unterstützt die nötige Verschlüsselung nicht. Öffne die App über https in Safari.</p>'; return;
  }
  try { await initRestoreState(); showLock((await kvGet("meta")) ? "unlock" : "setup"); }
  catch (e) { showLock("setup", "Speicher nicht verfügbar (privater Modus?)."); }
  initSW();
})();
