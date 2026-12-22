// Sperrbildschirm: Einrichten, Entsperren, Passwort vergessen, Wiederherstellungsschlüssel, Ersteinrichtung der Konten, Sicherungen.
import { $, esc, b64, today, parseSigned, fm } from "./util.js";
import { icon } from "./icons.js";
import { newDataKey, makeMeta, unlockPw, unlockRK, setPassword, genRK, fmtRK, normRK, encJSON, decJSON, parseBackup } from "./crypto.js";
import { kvGet, kvPut, kvDel, kvPutMany, kvReplaceAll, kvClear } from "./db.js";
import { app, freshState, migrate, flush, save } from "./store.js";
import { ui, render, toast, closeDrawer, closeSheet, paintBar } from "./ui.js";
import { APP_VERSION } from "./version.js";

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const LOGO = `<div class="logo"><img src="icon-192.png" alt="" width="72" height="72"></div>`;
let mode = "unlock", msg = "", pendingRK = null, hasBefore = false;

export function showLock(m, message) {
  mode = m; msg = message || "";
  $("#app").hidden = true; closeDrawer(); closeSheet();
  $("#lock").hidden = false; paintBar(); draw();
}
export function lock() {
  if (!app.KEY) return;
  flush().then(() => { app.KEY = null; app.S = null; ui.imp = null; $("#view").innerHTML = ""; showLock("unlock"); });
}
export function openApp() {
  $("#lock").hidden = true; $("#lock").innerHTML = ""; $("#app").hidden = false;
  render(); window.scrollTo(0, 0);
}
async function loadWith(key) {
  const data = await kvGet("data");
  app.S = migrate(data ? await decJSON(data, key) : freshState());
  app.KEY = key; ui.view = "home"; ui.imp = null; ui.month = today().slice(0, 7);
  flush();
  if (hasBefore) { hasBefore = false; await kvDel("before_restore"); }
  if (!app.S.onboarded) showLock("onboard"); else openApp();
}

function draw() {
  const L = $("#lock");
  const restore = `<input type="file" id="restoreFile" accept=".json,.hhb,application/json" hidden><button class="link" id="restoreBtn">Aus Sicherung wiederherstellen</button>`;
  if (mode === "setup") {
    L.innerHTML = `${LOGO}<h1>Haushaltsbuch einrichten</h1>
      <p>Deine Daten bleiben verschlüsselt auf diesem Gerät und werden nirgendwohin gesendet. Wähle ein Passwort – am besten einen kurzen Satz.</p>
      ${isStandalone() ? "" : `<p class="warn">Tipp: Installiere die App zuerst über <b>Teilen → Zum Home-Bildschirm</b> und richte sie dort ein. Safari und die installierte App speichern getrennt.</p>`}
      <form class="stack" id="lf"><label class="field"><span>Passwort (mind. 10 Zeichen)</span><input type="password" id="p1" autocomplete="new-password" required></label>
      <label class="field"><span>Passwort wiederholen</span><input type="password" id="p2" autocomplete="new-password" required></label>
      <p class="err" id="lerr">${esc(msg)}</p><button class="btn pri block" id="lgo">Einrichten</button></form>${restore}`;
  } else if (mode === "unlock") {
    L.innerHTML = `${LOGO}<h1>Haushaltsbuch</h1><p>Gib dein Passwort ein, um deine Daten zu entschlüsseln.</p>
      <form class="stack" id="lf"><input type="text" autocomplete="username" value="Haushaltsbuch" hidden>
      <label class="field"><span>Passwort</span><input type="password" id="p1" autocomplete="current-password" required></label>
      <p class="err" id="lerr">${esc(msg)}</p><button class="btn pri block" id="lgo">Entsperren</button></form>
      <button class="link" id="forgot">Passwort vergessen?</button>${hasBefore ? `<button class="link" id="undoRestore">Doch nicht wiederherstellen – vorherigen Stand zurückholen</button>` : ""}`;
  } else if (mode === "recover") {
    L.innerHTML = `${LOGO}<h1>Passwort zurücksetzen</h1><p>Gib deinen Wiederherstellungsschlüssel ein und lege ein neues Passwort fest.</p>
      <form class="stack" id="lf"><label class="field"><span>Wiederherstellungsschlüssel</span><input id="rk" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXX-XXXX-…" required></label>
      <label class="field"><span>Neues Passwort</span><input type="password" id="p1" autocomplete="new-password" required></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input type="password" id="p2" autocomplete="new-password" required></label>
      <p class="err" id="lerr">${esc(msg)}</p><button class="btn pri block" id="lgo">Passwort zurücksetzen</button></form>
      <button class="link" id="back">Zurück</button>`;
  } else if (mode === "showkey") {
    L.innerHTML = `${LOGO}<h1>Dein Wiederherstellungs&shy;schlüssel</h1>
      <p>Damit kommst du an deine Daten, falls du dein Passwort vergisst. Er wird nur dieses eine Mal angezeigt.</p>
      <div class="rk" id="rkv">${esc(fmtRK(pendingRK))}</div>
      <div class="stack" style="margin-top:14px"><button class="btn block" id="copy">Kopieren</button>
      <p class="warn" style="margin:0">Bewahre ihn getrennt vom iPhone auf, z.&nbsp;B. ausgedruckt oder im Passwortmanager. Ohne Passwort <b>und</b> ohne diesen Schlüssel sind deine Daten verloren.</p>
      <label class="chk"><input type="checkbox" id="ack"> Ich habe den Schlüssel sicher aufbewahrt.</label>
      <button class="btn pri block" id="lgo" disabled>Weiter</button></div>`;
  } else if (mode === "onboard") {
    const A = app.S.accounts;
    L.innerHTML = `${LOGO}<h1>Deine Konten</h1><p>Trag die heutigen Kontostände ein. Alles, was du ab jetzt erfasst, wird damit verrechnet. Das geht auch später unter Menü → Konten.</p>
      <form class="stack" id="lf">${A.map(a => `<label class="field"><span>${esc(a.name)}${a.kind === "depot" ? " – aktueller Wert" : ""}</span><input inputmode="decimal" data-ob="${esc(a.id)}" placeholder="0,00 €"></label>`).join("")}
      <p class="hint" style="margin:0">Kein Tagesgeld oder Depot? Leer lassen und später unter Konten löschen oder umbenennen.</p>
      <p class="err" id="lerr"></p><button class="btn pri block" id="lgo">Fertig</button></form>
      <button class="link" id="skip">Überspringen</button>`;
  }
  wire();
  const f = L.querySelector("#p1,#rk,[data-ob]"); if (f) setTimeout(() => f.focus(), 60);
}
const busy = (on, label) => { const b = $("#lgo"); if (!b) return; b.disabled = on; if (label) b.textContent = label; };
const lerr = m => { const e = $("#lerr"); if (e) e.textContent = m; };

function wire() {
  const L = $("#lock");
  L.querySelector("#forgot")?.addEventListener("click", () => showLock("recover"));
  L.querySelector("#back")?.addEventListener("click", () => showLock("unlock"));
  L.querySelector("#undoRestore")?.addEventListener("click", () => undoRestore().catch(() => toast("Das hat nicht geklappt. Bitte versuch es noch einmal.")));
  L.querySelector("#restoreBtn")?.addEventListener("click", () => $("#restoreFile").click());
  L.querySelector("#restoreFile")?.addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; restoreBackup(f); });
  L.querySelector("#skip")?.addEventListener("click", () => { app.S.onboarded = true; save(); openApp(); });
  if (mode === "showkey") {
    $("#ack").addEventListener("change", e => { $("#lgo").disabled = !e.target.checked; });
    $("#copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(fmtRK(pendingRK)); toast("Kopiert – leg ihn jetzt im Passwortmanager ab"); } catch (e) { toast("Kopieren nicht möglich – bitte abschreiben"); } });
    $("#lgo").addEventListener("click", () => { pendingRK = null; if (!app.S.onboarded) showLock("onboard"); else openApp(); });
    return;
  }
  $("#lf").addEventListener("submit", async ev => {
    ev.preventDefault();
    try {
      if (mode === "onboard") {
        const now = Date.now(), d = today();
        for (const inp of L.querySelectorAll("[data-ob]")) {
          const v = inp.value.trim() ? parseSigned(inp.value) : 0;
          if (v === null) return lerr("Ungültiger Betrag bei " + inp.closest("label").querySelector("span").textContent);
          const a = app.S.accounts.find(x => x.id === inp.dataset.ob);
          if (inp.value.trim()) Object.assign(a, { start: v, startDate: d, startAt: now });
        }
        app.S.onboarded = true; save(); openApp(); return;
      }
      const p1 = $("#p1").value, p2 = $("#p2") ? $("#p2").value : null;
      if (mode === "setup") {
        if (p1.length < 10) return lerr("Das Passwort braucht mindestens 10 Zeichen.");
        if (p1 !== p2) return lerr("Die Passwörter stimmen nicht überein.");
        busy(true, "Richte ein …");
        const key = await newDataKey(); pendingRK = genRK();
        const meta = await makeMeta(key, p1, pendingRK);
        app.KEY = key; app.S = freshState();
        await kvPutMany({ meta, data: await encJSON(app.S, key) });
        try { await navigator.storage?.persist?.(); } catch (e) { }
        showLock("showkey");
      } else if (mode === "unlock") {
        busy(true, "Entsperre …");
        const meta = await kvGet("meta"); let key;
        try { key = await unlockPw(meta, p1); } catch (e) { busy(false, "Entsperren"); $("#p1").select(); return lerr("Falsches Passwort."); }
        await loadWith(key);
      } else if (mode === "recover") {
        const rk = normRK($("#rk").value);
        if (rk.length !== 32) return lerr("Der Schlüssel hat 32 Zeichen (8 Blöcke à 4).");
        if (p1.length < 10) return lerr("Das neue Passwort braucht mindestens 10 Zeichen.");
        if (p1 !== p2) return lerr("Die Passwörter stimmen nicht überein.");
        busy(true, "Prüfe Schlüssel …");
        const meta = await kvGet("meta"); let key;
        try { key = await unlockRK(meta, rk); } catch (e) { busy(false, "Passwort zurücksetzen"); return lerr("Dieser Wiederherstellungsschlüssel passt nicht."); }
        await kvPut("meta", await setPassword(meta, key, p1));
        await loadWith(key); toast("Neues Passwort gesetzt");
      }
    } catch (e) { busy(false, "Erneut versuchen"); lerr("Etwas ist schiefgelaufen: " + (e && e.message || e)); }
  });
}

/* ---------- Sicherungen ---------- */
const encW = w => ({ iv: b64(w.iv), ct: b64(w.ct) });
// „Letzte Sicherung“ setzt erst der Aufrufer, wenn die Datei wirklich gespeichert oder geteilt wurde.
export async function makeBackup() {
  await flush();
  const at = Date.now(), meta = await kvGet("meta"), data = await encJSON({ ...app.S, lastBackup: at }, app.KEY);
  const text = JSON.stringify({ format: "haushaltsbuch-backup", v: 1, app: APP_VERSION, created: new Date(at).toISOString(),
    meta: { v: meta.v, it: meta.it, rit: meta.rit, salt: b64(meta.salt), rsalt: b64(meta.rsalt), wp: encW(meta.wp), wr: encW(meta.wr) }, data: encW(data) });
  return { text, at };
}
// Der bisherige Stand bleibt als "before_restore" liegen, bis sich die Sicherung erfolgreich entsperren ließ.
export async function restoreBackup(file) {
  if (!file) return;
  let b;
  try { b = parseBackup(await file.text()); } catch (e) { return toast("Diese Datei ist keine gültige oder eine beschädigte Sicherung. Es wurde nichts geändert."); }
  if ((await kvGet("meta")) && !confirm("Die Sicherung ersetzt ALLE Daten auf diesem Gerät. Danach entsperrst du mit dem Passwort, das zum Zeitpunkt der Sicherung galt. Fortfahren?")) return;
  if (app.KEY) await flush();
  app.KEY = null; app.S = null; ui.imp = null; $("#view").innerHTML = "";
  const meta = await kvGet("meta"), data = await kvGet("data"), before = (await kvGet("before_restore")) || (meta && data ? { meta, data } : null);
  try { await kvReplaceAll({ meta: b.meta, data: b.data, ...(before ? { before_restore: before } : {}) }); }
  catch (e) { return showLock(meta ? "unlock" : "setup", "Wiederherstellen fehlgeschlagen. Es wurde nichts geändert."); }
  hasBefore = !!before;
  showLock("unlock", "Sicherung vom " + new Date(b.created).toLocaleDateString("de-DE") + " geladen. Entsperre mit dem damaligen Passwort.");
}
async function undoRestore() {
  const before = await kvGet("before_restore"); if (!before) return;
  await kvReplaceAll(before); hasBefore = false;
  showLock("unlock", "Dein vorheriger Stand ist zurück. Entsperre mit deinem bisherigen Passwort.");
}
export async function initRestoreState() { hasBefore = !!(await kvGet("before_restore")); }
export async function wipeAll() { app.KEY = null; app.S = null; await kvClear(); hasBefore = false; showLock("setup", "Alle Daten wurden gelöscht."); }
export function showNewKey(rk) { pendingRK = rk; showLock("showkey"); }
