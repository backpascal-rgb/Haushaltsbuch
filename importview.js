// Import-Ansicht: CSV wählen, prüfen, zuordnen, übernehmen.
import { $, esc, fm, dShort, today } from "./util.js";
import { icon } from "./icons.js";
import { app, save } from "./store.js";
import { TR } from "./defaults.js";
import { decodeBytes, parseCSV, findHeader, guessMap, buildRows, markDups, linkDups, ruleKey, learn, rowToEntry, allCats } from "./importer.js";
import { inheritFix } from "./calc.js";
import { ui, render, go, toast, registerView, keep } from "./ui.js";
import { accName, catIcon } from "./shared.js";

const S = () => app.S;
const accOpts = sel => S().accounts.filter(a => a.kind !== "depot").map(a => `<option value="${esc(a.id)}"${a.id === sel ? " selected" : ""}>${esc(a.name)}</option>`).join("");

const toOpts = (own, sel, type) => S().accounts.filter(a => a.id !== own).map(a => `<option value="${esc(a.id)}"${a.id === sel ? " selected" : ""}>${type === "out" ? "nach" : "von"} ${esc(a.name)}</option>`).join("") + `<option value=""${sel ? "" : " selected"}>${type === "out" ? "nach" : "von"} anderem Konto (nicht erfasst)</option>`;

async function start(file, acc) {
  if (!file) return;
  if (file.size > 10e6) return toast("Datei ist zu groß (max. 10 MB)");
  if (/\.pdf$/i.test(file.name)) return toast("PDF geht nicht – bitte die Umsätze als CSV exportieren");
  const rows = parseCSV(decodeBytes(await file.arrayBuffer())), hi = findHeader(rows);
  if (hi < 0) return toast("Format nicht erkannt: keine Spalten für Datum und Betrag gefunden");
  const headers = rows[hi].map((h, i) => h || "Spalte " + (i + 1));
  ui.imp = { name: file.name, acc, headers, body: rows.slice(hi + 1).filter(r => r.length > 1), map: guessMap(headers), show: "all", learn: true };
  ui.imp.rows = buildRows(S(), ui.imp); render(); window.scrollTo(0, 0);
}
function render_(el) {
  const I = ui.imp;
  if (!I) {
    el.innerHTML = `<div class="card stack"><p style="margin:0">Exportiere in deiner Banking-App oder auf der Website der Bank die <b>Umsätze als CSV-Datei</b> und wähle sie hier aus. Die App ordnet die Buchungen automatisch zu und lernt aus deinen Korrekturen.</p>
      <label class="field"><span>In welches Konto?</span><select id="iAcc">${accOpts((S().accounts.find(a => a.kind === "giro") || S().accounts[0] || {}).id)}</select></label>
      <input type="file" id="iFile" accept=".csv,.txt,text/csv,text/plain,text/comma-separated-values" hidden>
      <button class="btn pri block" id="iPick">${icon("import", 22)} CSV-Datei auswählen</button></div>
      <p class="hint">Die Datei wird nur auf diesem Gerät gelesen und nicht hochgeladen. Lösch sie nach dem Import in der Dateien-App – sie ist unverschlüsselt.</p>
      <p class="hint">Vorgemerkte (noch nicht gebuchte) Umsätze werden erkannt und standardmäßig nicht übernommen. PDF-Kontoauszüge werden nicht unterstützt.</p>`;
    $("#iPick").addEventListener("click", () => $("#iFile").click());
    $("#iFile").addEventListener("change", ev => { const f = ev.target.files[0]; ev.target.value = ""; start(f, $("#iAcc").value); });
    return;
  }
  const R = I.rows, nOn = R.filter(r => r.on).length, nOpen = R.filter(r => r.how === "offen").length, nDup = R.filter(r => r.dup).length, nPend = R.filter(r => r.pending).length;
  const opt = (k, label, none) => `<label class="field"><span>${label}</span><select data-m="${k}">${none ? '<option value="-1">(keine)</option>' : ""}${k === "a" && I.map.s >= 0 && I.map.h >= 0 ? `<option value="sh"${I.map.a === "sh" ? " selected" : ""}>Soll/Haben-Spalten</option>` : ""}${I.headers.map((h, i) => `<option value="${i}"${String(I.map[k]) === String(i) ? " selected" : ""}>${esc(h)}</option>`).join("")}</select></label>`;
  const shown = R.map((r, i) => [r, i]).filter(([r]) => I.show === "all" || (I.show === "open" ? r.how === "offen" : I.show === "dup" ? r.dup : r.pending));
  const chips = [["all", "Alle " + R.length], ["open", "Offen " + nOpen], ["dup", "Doppelt " + nDup]]; if (nPend) chips.push(["pend", "Vorgemerkt " + nPend]);
  el.innerHTML = `<div class="card"><b>${esc(I.name)}</b><p class="hint" style="margin-top:2px">${R.length} Buchungen für ${esc(accName(I.acc))} · ${R.length - nOpen} zugeordnet · ${nOpen} offen${nDup ? ` · ${nDup} doppelt` : ""}${nPend ? ` · ${nPend} vorgemerkt` : ""}</p></div>
    <details class="map"${R.length ? "" : " open"}><summary>Spalten anpassen</summary><div class="grid2">${opt("d", "Datum")}${opt("a", "Betrag")}${opt("p", "Empfänger", 1)}${opt("v", "Verwendungszweck", 1)}${opt("st", "Status (vorgemerkt)", 1)}${opt("sh", "Soll/Haben-Kennzeichen", 1)}</div></details>
    <div class="chips" style="margin-top:14px">${chips.map(([k, l]) => `<button class="chip${I.show === k ? " on" : ""}" data-s="${k}">${l}</button>`).join("")}</div>
    <div class="rows" style="margin-top:12px">${shown.length ? shown.map(([r, i]) => {
      const opts = [...allCats(S(), r.type), TR].map(c => `<option${c === r.cat ? " selected" : ""}>${esc(c)}</option>`).join("");
      const tag = r.pending ? `<span class="tag dup">vorgemerkt</span>` : r.dup ? `<span class="tag dup">${esc(r.dup)}</span>` : r.how === "offen" ? '<span class="tag open">offen</span>' : r.how === "manuell" ? '<span class="tag">geändert</span>' : `<span class="tag ok">${r.how === "Regel" ? "Regel" : "auto"}</span>`;
      const tr = r.cat === TR ? " · " + (r.type === "out" ? "→ " : "von ") + accName(r.to) : "";
      return `<div class="irow${r.on ? "" : " off"}"><input type="checkbox" data-on="${i}"${r.on ? " checked" : ""} aria-label="Übernehmen">
        <div><div class="t">${esc(r.payee || r.purpose.slice(0, 60) || "–")} ${tag}</div><small>${esc(dShort(r.date))}${esc(tr)}${r.payee && r.purpose ? " · " + esc(r.purpose.slice(0, 110)) : ""}</small></div>
        <span class="amt num ${r.cat === TR ? "tr" : r.type === "in" ? "in" : ""}">${r.type === "in" ? "+" : "−"}${esc(fm(r.amount))}</span>
        <div class="isel">${catIcon(r.cat, 30)}<select data-c="${i}" aria-label="Kategorie">${opts}</select>${r.cat === TR ? `<span></span><select data-to="${i}" aria-label="${r.type === "out" ? "Nach Konto" : "Von Konto"}">${toOpts(I.acc, r.to, r.type)}</select>` : ""}</div></div>`; }).join("") : `<p class="empty" style="margin:0">${R.length ? "Nichts in diesem Filter." : "Keine Buchungen erkannt – prüfe die Spalten oben."}</p>`}</div>
    <label class="chk" style="margin:16px 4px 96px"><input type="checkbox" id="iLearn"${I.learn ? " checked" : ""}> Meine Änderungen als Regel für künftige Importe merken</label>
    <div class="ibar"><button class="btn" id="iCancel">Abbrechen</button><button class="btn pri" id="iGo"${nOn ? "" : " disabled"}>${nOn} importieren</button></div>`;
  el.querySelectorAll("[data-m]").forEach(s => s.addEventListener("change", () => { const v = s.value; I.map[s.dataset.m] = v === "sh" ? "sh" : +v; I.rows = buildRows(S(), I); render(); }));
  el.querySelectorAll("[data-s]").forEach(b => b.addEventListener("click", () => { I.show = b.dataset.s; render(); }));
  el.querySelectorAll("[data-on]").forEach(c => c.addEventListener("change", () => { R[+c.dataset.on].on = c.checked; keep(render); }));
  el.querySelectorAll("select[data-c]").forEach(s => s.addEventListener("change", () => {
    const r = R[+s.dataset.c]; r.cat = s.value; r.how = "manuell"; r.changed = true; r.rule = null;
    const k = ruleKey(r.payee, r.purpose); let n = 0;
    if (k) for (const o of R) if (o !== r && o.type === r.type && o.how === "offen" && ruleKey(o.payee, o.purpose) === k) { o.cat = r.cat; o.to = r.to; o.how = "manuell"; o.changed = true; n++; }
    markDups(S(), I, R);
    keep(render); if (n) toast(n + " weitere von „" + k + "“ ebenfalls zugeordnet");
  }));
  el.querySelectorAll("select[data-to]").forEach(s => s.addEventListener("change", () => {
    const r = R[+s.dataset.to]; r.to = s.value; r.how = "manuell"; r.changed = true; r.rule = null; markDups(S(), I, R); keep(render);
  }));
  $("#iLearn").addEventListener("change", e => { I.learn = e.target.checked; });
  $("#iCancel").addEventListener("click", () => { ui.imp = null; render(); });
  $("#iGo").addEventListener("click", () => {
    const todo = R.filter(r => r.on), now = Date.now(), learned = new Set(); let n = 0;
    for (const r of todo) {
      if (I.learn && r.changed) { const k = learn(S(), r.type, r.payee, r.purpose, r.cat, r.to); if (k) { learned.add(k); r.rule = k; } }
      const e = rowToEntry(S(), I, r, now + n), ex = S().entries.findIndex(x => x.id === e.id);
      if (ex >= 0) S().entries[ex] = e; else S().entries.push(e); n++;
    }
    linkDups(S(), R); inheritFix(S(), new Set(todo.map(r => r.id)));
    save(); if (todo.length) ui.month = todo[0].date.slice(0, 7);
    ui.imp = null; ui.filter = "all"; ui.q = ""; ui.day = null; go("home");
    toast(n + " Buchungen importiert" + (learned.size ? ", " + learned.size + (learned.size > 1 ? " Regeln" : " Regel") + " gemerkt" : ""));
  });
}
registerView("import", { render: render_, title: "Kontoauszug importieren" });
