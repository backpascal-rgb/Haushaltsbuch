// Menü-Ansichten: Konten, Kategorien (Farbe/Symbol), Regeln, Vorlagen, Sicherung, Passwort, Datenschutz & Hilfe.
import { $, esc, fm, today, newId, centsToInput, parseSigned, parseAmt, norm } from "./util.js";
import { icon, CAT_ICONS } from "./icons.js";
import { app, save, flush, allCats, meta } from "./store.js";
import { ACC_KINDS, OTHER, TR, SPLIT, COLOR_NAMES } from "./defaults.js";
import { balance } from "./calc.js";
import { kvGet, kvPut } from "./db.js";
import { unlockPw, setPassword, setRK, genRK } from "./crypto.js";
import { ui, render, toast, registerView, openSheet, closeSheet, keep } from "./ui.js";
import { catIcon } from "./shared.js";
import { makeBackup, restoreBackup, wipeAll, showNewKey, lock } from "./lock.js";
import { versionLabel } from "./version.js";

const S = () => app.S;

/* ---------- Konten ---------- */
registerView("accounts", { title: "Konten", render(el) {
  const used = id => S().entries.some(e => e.acc === id || e.to === id);
  const kinds = sel => Object.entries(ACC_KINDS).map(([k, l]) => `<option value="${k}"${sel === k ? " selected" : ""}>${l}</option>`).join("");
  el.innerHTML = `<div class="list">${S().accounts.map(a => ui.editAcc === a.id ? `
      <div class="accedit stack"><label class="field"><span>Name</span><input id="aN" value="${esc(a.name)}" maxlength="40"></label>
      <label class="field"><span>Art</span><select id="aK">${kinds(a.kind)}</select></label>
      <div class="grid2"><label class="field"><span>${a.kind === "depot" ? "Startwert €" : "Startsaldo €"}</span><input id="aS" inputmode="decimal" value="${esc(centsToInput(a.start || 0))}"></label>
      <label class="field"><span>Stand vom</span><input id="aD" type="date" value="${esc(a.startDate || "")}"></label></div>
      <p class="hint" style="margin:0">Kontostand am Ende dieses Tages. Ohne Datum gilt er als Stand vor deiner ersten Buchung. Kreditkarte: offenen Betrag negativ eintragen.</p>
      <div class="grid2"><button class="btn" id="aCancel">Abbrechen</button><button class="btn pri" id="aSave">Speichern</button></div>
      ${S().accounts.length > 1 ? `<button class="btn danger block" id="aDel">${used(a.id) ? "Löschen nicht möglich – Konto hat Buchungen" : "Konto löschen"}</button>` : ""}</div>`
    : `<button class="acc" data-e="${esc(a.id)}"><span><b>${esc(a.name)}</b><br><small>${esc(ACC_KINDS[a.kind] || "")}</small></span><b class="num">${esc(fm(balance(S(), a)))}</b></button>`).join("")}</div>
    <section class="sec"><h2 class="h2m">Konto hinzufügen</h2><div class="card stack">
      <label class="field"><span>Name</span><input id="nN" placeholder="z. B. Kreditkarte" maxlength="40"></label>
      <div class="grid2"><label class="field"><span>Art</span><select id="nK">${kinds("giro")}</select></label>
      <label class="field"><span>Stand heute €</span><input id="nS" inputmode="decimal" placeholder="0,00"></label></div>
      <button class="btn pri block" id="nAdd">Hinzufügen</button></div></section>
    <p class="hint">Tagesgeld und Depot erscheinen als eigene Kacheln. Geld zwischen deinen Konten verschiebst du mit einer Umbuchung – sie zählt nicht als Ausgabe.</p>`;
  el.querySelectorAll("[data-e]").forEach(b => b.addEventListener("click", () => { ui.editAcc = b.dataset.e; render(); }));
  $("#aCancel")?.addEventListener("click", () => { ui.editAcc = null; render(); });
  $("#aSave")?.addEventListener("click", () => {
    const a = S().accounts.find(x => x.id === ui.editAcc), n = $("#aN").value.trim(), st = $("#aS").value.trim() ? parseSigned($("#aS").value) : 0, d = $("#aD").value;
    if (!n) return toast("Bitte einen Namen eingeben"); if (st === null) return toast("Ungültiger Betrag");
    if (d !== (a.startDate || "")) a.startAt = d === today() ? Date.now() : 9e15;
    Object.assign(a, { name: n, kind: $("#aK").value, start: st, startDate: d }); ui.editAcc = null; save(); render();
  });
  $("#aDel")?.addEventListener("click", () => {
    if (used(ui.editAcc)) return toast("Erst die Buchungen dieses Kontos löschen oder verschieben");
    S().accounts = S().accounts.filter(x => x.id !== ui.editAcc); ui.editAcc = null; save(); render();
  });
  $("#nAdd").addEventListener("click", () => {
    const n = $("#nN").value.trim(), st = $("#nS").value.trim() ? parseSigned($("#nS").value) : 0;
    if (!n) return $("#nN").focus(); if (st === null) return toast("Ungültiger Betrag");
    S().accounts.push({ id: newId(), name: n, kind: $("#nK").value, start: st, startDate: today(), startAt: Date.now(), snaps: [] }); save(); render(); toast("Konto „" + n + "“ angelegt");
  });
} });

/* ---------- Kategorien ---------- */
function pickLook(cat) {
  let m = { ...meta(cat) };
  const draw = () => {
    const P = openSheet(`<div class="shead"><h2>${catIcon(cat, 36)} ${esc(cat)}</h2><button class="icon" data-close aria-label="Schließen">${icon("x")}</button></div>
      <div class="field"><span>Farbe</span><div class="swatches">${COLOR_NAMES.map((n, i) => `<button class="swc c${i + 1}${m.c === i + 1 ? " on" : ""}" data-col="${i + 1}" aria-label="${n}"></button>`).join("")}</div></div>
      <div class="field"><span>Symbol</span><div class="icons c${m.c}">${CAT_ICONS.map(n => `<button class="ib${m.i === n ? " on" : ""}" data-ic="${n}" aria-label="${n}">${icon(n, 22)}</button>`).join("")}</div></div>
      <button class="btn pri block" id="lSave">Übernehmen</button>`);
    P.querySelectorAll("[data-col]").forEach(b => b.addEventListener("click", () => { m.c = +b.dataset.col; draw(); }));
    P.querySelectorAll("[data-ic]").forEach(b => b.addEventListener("click", () => { m.i = b.dataset.ic; draw(); }));
    P.querySelector("#lSave").addEventListener("click", () => { S().catMeta[cat] = { c: m.c, i: m.i }; save(); closeSheet(); keep(render); });
  };
  draw();
}
function renameCat(t, old, nw) {
  const s = S();
  s.cats[t] = s.cats[t].map(c => c === old ? nw : c);
  if (s.catMeta[old]) { s.catMeta[nw] = s.catMeta[old]; delete s.catMeta[old]; } else s.catMeta[nw] = meta(old);
  if (t === "out") { if (s.budgets[old]) { s.budgets[nw] = s.budgets[old]; delete s.budgets[old]; } for (const o of Object.values(s.budgetOv)) if (old in o) { o[nw] = o[old]; delete o[old]; } if (s.rollover[old]) { s.rollover[nw] = s.rollover[old]; delete s.rollover[old]; } }
  s.rules.forEach(r => { if (r.t === t && r.cat === old) r.cat = nw; });
  s.templates.forEach(x => { if (x.type === t && x.cat === old) x.cat = nw; (x.splits || []).forEach(p => { if (p.cat === old) p.cat = nw; }); });
  let n = 0; s.entries.forEach(e => { if (e.type !== t) return; if (e.cat === old) { e.cat = nw; n++; } (e.splits || []).forEach(p => { if (p.cat === old) { p.cat = nw; n++; } }); });
  return n;
}
registerView("cats", { title: "Kategorien", render(el) {
  const sec = t => `<div class="list">${S().cats[t].map((c, i) => `<div class="li"><button class="lk" data-look="${esc(c)}" aria-label="Farbe und Symbol für ${esc(c)}">${catIcon(c, 40)}</button><input value="${esc(c)}" data-rn="${t}" data-i="${i}" aria-label="Kategorie ${esc(c)} umbenennen" maxlength="40"><button class="x" data-del="${t}" data-i="${i}" aria-label="${esc(c)} entfernen">${icon("trash", 20)}</button></div>`).join("")}
    <div class="li"><button class="lk" data-look="${OTHER}" aria-label="Farbe und Symbol für ${OTHER}">${catIcon(OTHER, 40)}</button><span class="fixed">${OTHER}</span><span></span></div>
    <div class="li"><span class="lk"><span class="ci c12" style="width:40px;height:40px">${icon("plus", 22)}</span></span><input placeholder="Neue Kategorie" data-new="${t}" maxlength="40"><button class="x add" data-add="${t}" aria-label="Hinzufügen">${icon("plus", 22)}</button></div></div>`;
  el.innerHTML = `<p class="hint" style="margin-top:0">Tippe auf das Symbol für Farbe und Symbol, auf den Namen zum Umbenennen. Buchungen, Budgets und Regeln werden mit angepasst.</p>
    <section class="sec"><h2 class="h2m">Ausgaben</h2>${sec("out")}</section><section class="sec"><h2 class="h2m">Einnahmen</h2>${sec("in")}</section>
    <section class="sec"><h2 class="h2m">Feste Arten</h2><div class="list">${[TR, SPLIT].map(c => `<div class="li"><button class="lk" data-look="${c}">${catIcon(c, 40)}</button><span class="fixed">${c}</span><span></span></div>`).join("")}</div></section>`;
  const exists = v => [...allCats("out"), ...allCats("in"), TR, SPLIT].some(c => c.toLowerCase() === v.toLowerCase());
  el.querySelectorAll("[data-look]").forEach(b => b.addEventListener("click", () => pickLook(b.dataset.look)));
  el.querySelectorAll("[data-rn]").forEach(inp => inp.addEventListener("change", () => {
    const t = inp.dataset.rn, old = S().cats[t][+inp.dataset.i], nw = inp.value.trim();
    if (!nw || nw === old) { inp.value = old; return; }
    if (exists(nw)) { inp.value = old; return toast("„" + nw + "“ gibt es schon"); }
    const n = renameCat(t, old, nw); save(); keep(render); toast("Umbenannt" + (n ? " – " + n + " Buchungen angepasst" : ""));
  }));
  el.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => {
    const t = b.dataset.del, c = S().cats[t][+b.dataset.i], s = S();
    const n = s.entries.filter(e => e.type === t && (e.cat === c || (e.splits || []).some(p => p.cat === c))).length;
    if (n && !confirm(`„${c}“ wird in ${n} Buchungen verwendet. Diese wandern nach „${OTHER}“. Fortfahren?`)) return;
    s.cats[t] = s.cats[t].filter(x => x !== c); delete s.budgets[c]; delete s.rollover[c]; for (const o of Object.values(s.budgetOv)) delete o[c];
    s.rules = s.rules.filter(r => !(r.t === t && r.cat === c));
    s.entries.forEach(e => { if (e.type !== t) return; if (e.cat === c) e.cat = OTHER; (e.splits || []).forEach(p => { if (p.cat === c) p.cat = OTHER; }); });
    s.templates.forEach(x => { if (x.type === t && x.cat === c) x.cat = OTHER; });
    save(); keep(render); toast("„" + c + "“ entfernt");
  }));
  el.querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => {
    const t = b.dataset.add, inp = el.querySelector(`[data-new="${t}"]`), v = inp.value.trim();
    if (!v) return inp.focus(); if (exists(v)) return toast("„" + v + "“ gibt es schon");
    S().cats[t].push(v); save(); keep(render); toast("Kategorie „" + v + "“ angelegt – tippe aufs Symbol für Farbe und Symbol");
  }));
} });

/* ---------- Regeln ---------- */
registerView("rules", { title: "Zuordnungsregeln", render(el) {
  const opt = t => [...allCats(t), TR].map(c => `<option>${esc(c)}</option>`).join("");
  el.innerHTML = `<p class="hint" style="margin-top:0">Enthält Empfänger oder Verwendungszweck das Stichwort, setzt der Import die Kategorie. Regeln entstehen automatisch, wenn du eine Zuordnung korrigierst. Neuere Regeln haben Vorrang.</p>
    <div class="list">${S().rules.length ? S().rules.map((r, i) => [r, i]).reverse().map(([r, i]) => `<div class="li">${catIcon(r.cat, 32)}<span><b>„${esc(r.k)}“</b> → ${esc(r.cat)}<br><small class="hint" style="margin:0">${r.t === "in" ? "Einnahme" : "Ausgabe"}</small></span><button class="x" data-rd="${i}" aria-label="Regel löschen">${icon("trash", 20)}</button></div>`).join("") : `<p class="hint" style="padding:12px 0">Noch keine eigenen Regeln.</p>`}</div>
    <section class="sec"><h2 class="h2m">Regel anlegen</h2><div class="card stack">
      <label class="field"><span>Stichwort</span><input id="rk" placeholder="z. B. hofladen meier" maxlength="60" autocapitalize="off"></label>
      <div class="grid2"><label class="field"><span>Art</span><select id="rt"><option value="out">Ausgabe</option><option value="in">Einnahme</option></select></label>
      <label class="field"><span>Kategorie</span><select id="rc">${opt("out")}</select></label></div>
      <button class="btn pri block" id="radd">Regel anlegen</button></div></section>`;
  $("#rt").addEventListener("change", e => { $("#rc").innerHTML = opt(e.target.value); });
  el.querySelectorAll("[data-rd]").forEach(b => b.addEventListener("click", () => { S().rules.splice(+b.dataset.rd, 1); save(); keep(render); }));
  $("#radd").addEventListener("click", () => {
    const k = norm($("#rk").value); if (k.length < 2) return $("#rk").focus();
    const t = $("#rt").value, cat = $("#rc").value;
    S().rules = S().rules.filter(r => !(r.k === k && r.t === t)); S().rules.push({ k, t, cat }); save(); render(); toast("Regel angelegt");
  });
} });

/* ---------- Vorlagen ---------- */
registerView("templates", { title: "Vorlagen", render(el) {
  const T = S().templates;
  el.innerHTML = `<p class="hint" style="margin-top:0">Vorlagen erscheinen oben im Plus-Fenster. Mit Betrag wird mit einem Tipp sofort eingetragen, ohne Betrag öffnet sich das Formular vorausgefüllt. Neue Vorlagen legst du beim Eintragen oder in der Detailansicht einer Buchung an.</p>
    ${T.length ? `<div class="list">${T.map(x => `<div class="li tpl">${catIcon(x.splits ? SPLIT : x.cat, 36)}<input value="${esc(x.name)}" data-tn="${esc(x.id)}" maxlength="30" aria-label="Name"><input inputmode="decimal" value="${x.amount ? esc(centsToInput(x.amount)) : ""}" placeholder="variabel" data-ta="${esc(x.id)}" aria-label="Betrag"><button class="x" data-td="${esc(x.id)}" aria-label="Vorlage löschen">${icon("trash", 20)}</button></div>`).join("")}</div>` : `<p class="empty">Noch keine Vorlagen.</p>`}`;
  const find = id => T.find(x => x.id === id);
  el.querySelectorAll("[data-tn]").forEach(i => i.addEventListener("change", () => { const v = i.value.trim(); if (v) { find(i.dataset.tn).name = v; save(); } }));
  el.querySelectorAll("[data-ta]").forEach(i => i.addEventListener("change", () => { const v = i.value.trim() ? parseAmt(i.value) : 0; if (v === null) return toast("Ungültiger Betrag"); find(i.dataset.ta).amount = v; save(); }));
  el.querySelectorAll("[data-td]").forEach(b => b.addEventListener("click", () => { S().templates = T.filter(x => x.id !== b.dataset.td); save(); keep(render); }));
} });

/* ---------- Sicherung & Export ---------- */
async function shareFile(name, text, mime) {
  const file = new File([text], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e && e.name === "AbortError") return false; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return true;
}
const accName = id => (S().accounts.find(a => a.id === id) || {}).name || "Anderes Konto";
function csvOf(list) {
  const q = s => '"' + String(s ?? "").replace(/"/g, '""') + '"', rows = [];
  for (const e of list.sort((a, b) => a.date.localeCompare(b.date))) {
    const parts = e.splits && e.splits.length ? e.splits : [{ cat: e.cat, amount: e.amount }];
    for (const p of parts) rows.push([e.date, { in: "Einnahme", out: "Ausgabe", tr: "Umbuchung" }[e.type], q(p.cat), (e.type === "out" ? "-" : "") + centsToInput(p.amount), q(accName(e.acc)), e.type === "tr" ? q(e.to ? accName(e.to) : "Anderes Konto") : "", q(e.memo), q(e.payee), q(e.text), e.fix ? "ja" : "", parts.length > 1 ? "ja" : ""].join(";"));
  }
  return "﻿" + ["Datum;Art;Kategorie;Betrag;Konto;Gegenkonto;Notiz;Empfänger;Verwendungszweck;Fix;Aufgeteilt", ...rows].join("\r\n");
}
registerView("backup", { title: "Sicherung & Export", async render(el) {
  const lb = S().lastBackup ? new Date(S().lastBackup).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }) : "noch nie";
  const y = ui.month.slice(0, 4);
  el.innerHTML = `<div class="card stack"><h2>Verschlüsselte Sicherung</h2>
      <p style="margin:0">Eine Datei mit all deinen Daten – verschlüsselt, öffnen lässt sie sich nur mit deinem Passwort oder Wiederherstellungsschlüssel. Speichere sie in iCloud Drive oder auf deinem Computer.</p>
      <p class="hint" style="margin:0">Letzte Sicherung: <b>${esc(lb)}</b></p>
      <button class="btn pri block" id="bMake">${icon("save", 22)} Sicherung erstellen</button></div>
    <div class="card stack" style="margin-top:16px"><h2>Wiederherstellen</h2>
      <p style="margin:0">Ersetzt alle Daten auf diesem Gerät durch die Sicherung, z.&nbsp;B. auf einem neuen iPhone oder dem iPad.</p>
      <input type="file" id="bFile" accept=".json,.hhb,application/json" hidden><button class="btn block" id="bPick">Sicherung auswählen</button>
      <div id="prevBox"></div></div>
    <div class="card stack" style="margin-top:16px"><h2>Export als CSV</h2>
      <p style="margin:0">Für Excel oder Numbers. <b>Achtung:</b> Diese Datei ist <b>nicht</b> verschlüsselt.</p>
      <div class="grid2"><button class="btn" id="cM">Monat</button><button class="btn" id="cY">Jahr ${esc(y)}</button></div>
      <button class="btn block" id="cA">Alles exportieren</button></div>
    <p class="hint">Wichtig: Löschst du die App vom Home-Bildschirm, sind die Daten auf dem Gerät weg. Dann hilft nur eine Sicherung.</p>`;
  $("#bMake").addEventListener("click", async () => { const txt = await makeBackup(); if (await shareFile(`haushaltsbuch-sicherung-${today()}.json`, txt, "application/json")) { save(); toast("Sicherung erstellt"); render(); } });
  $("#bPick").addEventListener("click", () => $("#bFile").click());
  $("#bFile").addEventListener("change", e => restoreBackup(e.target.files[0]));
  const exp = (list, name) => list.length ? shareFile(name, csvOf(list), "text/csv") : toast("Keine Buchungen in diesem Zeitraum");
  $("#cM").addEventListener("click", () => exp(S().entries.filter(e => e.date.startsWith(ui.month)), `haushaltsbuch-${ui.month}.csv`));
  $("#cY").addEventListener("click", () => exp(S().entries.filter(e => e.date.startsWith(y)), `haushaltsbuch-${y}.csv`));
  $("#cA").addEventListener("click", () => exp([...S().entries], `haushaltsbuch-alles-${today()}.csv`));
  const prev = await kvGet("data_prev");
  if (prev && $("#prevBox")) {
    $("#prevBox").innerHTML = `<button class="btn ghost block" id="bPrev">Stand vor dem letzten Update zurückholen</button>`;
    $("#bPrev").addEventListener("click", async () => {
      if (!confirm("Alle Änderungen seit dem letzten App-Update gehen verloren. Fortfahren?")) return;
      await kvPut("data", prev); app.S = null; lock(); toast("Stand vor dem Update geladen – bitte entsperren");
    });
  }
} });

/* ---------- Passwort & Schlüssel ---------- */
registerView("security", { title: "Passwort & Schlüssel", render(el) {
  el.innerHTML = `<form class="card stack" id="pwF"><h2>Passwort ändern</h2>
      <label class="field"><span>Aktuelles Passwort</span><input type="password" id="pOld" autocomplete="current-password"></label>
      <label class="field"><span>Neues Passwort (mind. 10 Zeichen)</span><input type="password" id="pNew" autocomplete="new-password"></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input type="password" id="pNew2" autocomplete="new-password"></label>
      <p class="err" id="pErr"></p><button class="btn pri block" id="pGo">Passwort ändern</button></form>
    <div class="card stack" style="margin-top:16px"><h2>Wiederherstellungsschlüssel</h2>
      <p style="margin:0">Verloren? Erzeuge einen neuen. Der alte funktioniert danach auf diesem Gerät nicht mehr.</p>
      <p class="hint" style="margin:0">Ältere Sicherungsdateien öffnen sich weiter mit dem Passwort und Schlüssel von damals. Erstelle danach eine neue Sicherung.</p>
      <label class="field"><span>Aktuelles Passwort zur Bestätigung</span><input type="password" id="kPw" autocomplete="current-password"></label>
      <p class="err" id="kErr"></p><button class="btn block" id="kGo">Neuen Schlüssel erzeugen</button></div>
    <p class="hint">Die App sperrt sich automatisch, wenn sie länger als 5 Minuten im Hintergrund war.</p>`;
  const check = async pw => { const m = await kvGet("meta"); try { await unlockPw(m, pw); return m; } catch (e) { return null; } };
  $("#pwF").addEventListener("submit", async ev => {
    ev.preventDefault(); const err = m => { $("#pErr").textContent = m; };
    const n1 = $("#pNew").value, n2 = $("#pNew2").value;
    if (n1.length < 10) return err("Das neue Passwort braucht mindestens 10 Zeichen."); if (n1 !== n2) return err("Die neuen Passwörter stimmen nicht überein.");
    $("#pGo").disabled = true; $("#pGo").textContent = "Prüfe …";
    const m = await check($("#pOld").value);
    if (!m) { $("#pGo").disabled = false; $("#pGo").textContent = "Passwort ändern"; return err("Das aktuelle Passwort ist falsch."); }
    await kvPut("meta", await setPassword(m, app.KEY, n1)); render(); toast("Passwort geändert");
  });
  $("#kGo").addEventListener("click", async () => {
    $("#kGo").disabled = true;
    const m = await check($("#kPw").value);
    if (!m) { $("#kGo").disabled = false; $("#kErr").textContent = "Das Passwort ist falsch."; return; }
    const rk = genRK(); await kvPut("meta", await setRK(m, app.KEY, rk)); showNewKey(rk);
  });
} });

/* ---------- Datenschutz & Hilfe ---------- */
registerView("about", { title: "Hilfe & Datenschutz", render(el) {
  el.innerHTML = `<div class="card stack"><h2>Erinnerungen einrichten</h2>
      <p style="margin:0">Web-Apps dürfen auf dem iPhone keine Benachrichtigungen zu festen Uhrzeiten planen. Am zuverlässigsten ist die <b>Erinnerungen-App</b>:</p>
      <ol class="ol"><li>Erinnerungen öffnen → neue Erinnerung „Haushaltsbuch: Ausgaben eintragen“.</li>
      <li>Auf ⓘ tippen → <b>Datum</b> und <b>Uhrzeit</b> (z. B. 20:30) einschalten → <b>Wiederholen: Täglich</b>.</li>
      <li>Zweite Erinnerung „Depotwert eintragen“ → Datum: 1. des nächsten Monats → <b>Wiederholen: Monatlich</b>.</li></ol>
      <p class="hint" style="margin:0">Zusätzlich zeigt die App abends einen Hinweis, wenn du heute noch nichts eingetragen hast, und am Monatsanfang den Monatsabschluss mit Depotwert.</p></div>
    <div class="card stack" style="margin-top:16px"><h2>Wo sind meine Daten?</h2>
      <p style="margin:0">Ausschließlich auf diesem Gerät, verschlüsselt mit AES-256. Der Schlüssel entsteht aus deinem Passwort (PBKDF2, 600.000 Runden) und verlässt das Gerät nie. Die App darf technisch keine Verbindung zu fremden Servern aufbauen.</p></div>
    <div class="card stack" style="margin-top:16px"><h2>Was ich wissen sollte</h2>
      <ul class="ol"><li>Passwort <b>und</b> Wiederherstellungsschlüssel verloren = Daten verloren.</li>
      <li>App vom Home-Bildschirm löschen oder Gerät verlieren = Daten weg, außer du hast eine Sicherung.</li>
      <li>iPhone und iPad haben getrennte Daten. Übertragen geht nur per Sicherung – sie ersetzt alles auf dem Zielgerät.</li>
      <li>Safari und die installierte App speichern getrennt. Nutze immer die App vom Home-Bildschirm.</li>
      <li>Exportierte CSV-Dateien und Bank-CSVs sind unverschlüsselt – lösche sie nach Gebrauch.</li>
      <li>Schütze dein GitHub-Konto mit Zwei-Faktor-Anmeldung: Wer es übernimmt, kann den App-Code verändern.</li></ul></div>
    <div class="card stack" style="margin-top:16px"><h2>Bedienung</h2>
      <ul class="ol"><li>Buchung antippen: Details.</li><li>Nach rechts wischen: bearbeiten.</li><li>Nach links wischen: Löschen-Knopf, ganz durchwischen löscht sofort (mit Rückgängig).</li><li>Kalender in „Buchungen“: Tag antippen zeigt nur diesen Tag.</li></ul></div>
    <div class="card stack" style="margin-top:16px"><h2>Alle Daten löschen</h2>
      <p style="margin:0">Entfernt alle Buchungen, Einstellungen und Schlüssel von diesem Gerät. Nicht umkehrbar.</p>
      <button class="btn danger-o block" id="wipe">Alles löschen</button></div>
    <p class="hint">Haushaltsbuch ${esc(versionLabel())}</p>`;
  $("#wipe").addEventListener("click", async () => {
    const a = prompt("Zum Bestätigen LÖSCHEN eintippen:");
    if (!a || a.trim().toUpperCase() !== "LÖSCHEN") return toast("Abgebrochen");
    await wipeAll();
  });
} });
