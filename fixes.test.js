// Regressionstests zu den Fehlerbehebungen in Version 2.1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { app, freshState, migrate, renameCat } from "./store.js";
import { buildRows, classify, learn, linkDups, markDups, rowToEntry } from "./importer.js";
import { fixStatus, inheritFix, inDaily, monthLeft, monthsWithData } from "./calc.js";
import { newDataKey, makeMeta, encJSON, parseBackup } from "./crypto.js";
import { b64 } from "./util.js";

const imp = (rows, acc = "giro") => ({ acc, body: rows, map: { d: 0, vd: -1, a: 1, s: -1, h: -1, sh: -1, p: 2, v: 3, st: -1 } });
const E = o => ({ id: Math.random().toString(36).slice(2), type: "out", acc: "giro", cat: "Lebensmittel", memo: "", created: 1, ...o });

test("Sicherung: gültige Datei wird gelesen, jede beschädigte vorher abgelehnt", async () => {
  const key = await newDataKey(), m = await makeMeta(key, "passwort123", "A".repeat(32), 1000, 1000), d = await encJSON({ a: 1 }, key), w = x => ({ iv: b64(x.iv), ct: b64(x.ct) });
  const mk = () => ({ format: "haushaltsbuch-backup", v: 1, created: "2026-12-01", meta: { v: 1, it: m.it, rit: m.rit, salt: b64(m.salt), rsalt: b64(m.rsalt), wp: w(m.wp), wr: w(m.wr) }, data: w(d) });
  assert.deepEqual(parseBackup(JSON.stringify(mk())).data.ct, d.ct);
  for (const f of [j => { delete j.data; }, j => { j.meta.salt = "AAAA"; }, j => { j.data.ct = "%%%"; }, j => { delete j.meta.wp; }, j => { j.meta.it = "x"; }, j => { j.format = "x"; }]) { const j = mk(); f(j); assert.throws(() => parseBackup(JSON.stringify(j))); }
  assert.throws(() => parseBackup(JSON.stringify(mk()).slice(0, 300)));
});
test("Fixkosten: importierte Miete wird nicht noch einmal angeboten", () => {
  const S = freshState(0);
  S.entries = [E({ id: "a", cat: "Wohnen", amount: 85000, date: "2026-11-01", memo: "Miete", fix: true }), E({ id: "n", cat: "Abos & Verträge", amount: 1399, date: "2026-11-05", payee: "PayPal Europe", text: "Netflix.com", fix: true })];
  assert.equal(fixStatus(S, "2026-12").missing.length, 2);
  S.entries.push(E({ id: "b", cat: "Wohnen", amount: 85000, date: "2026-12-02", payee: "Vermieter Schulz", imp: true }), E({ id: "s", cat: "Abos & Verträge", amount: 1099, date: "2026-12-05", payee: "PayPal Europe", text: "Spotify AB", imp: true }));
  assert.deepEqual(fixStatus(S, "2026-12").missing.map(e => e.id), ["n"]);
  inheritFix(S, new Set(["b", "s"]));
  assert.equal(S.entries.find(e => e.id === "b").fix, true); assert.ok(!S.entries.find(e => e.id === "s").fix);
  assert.equal(fixStatus(S, "2027-01").missing.length, 1);
});
test("Doppelte: spätere Bankbuchung wird erkannt, zwei gleiche Einkäufe bleiben zwei", () => {
  const S = freshState(0); S.entries = [E({ id: "x", amount: 350, date: "2026-12-19" })];
  const rows = [["19.12.2026", "-3,50", "Baecker A", ""], ["21.12.2026", "-3,50", "Baecker B", ""], ["28.12.2026", "-3,50", "Baecker C", ""]];
  assert.deepEqual(buildRows(S, imp(rows.slice(1))).map(r => r.on), [true, false]);
  const R = buildRows(S, imp(rows)); assert.deepEqual(R.map(r => r.on), [true, true, false]);
  linkDups(S, R);
  const again = buildRows(S, imp(rows)); assert.equal(again.find(r => r.payee === "Baecker A").dup, "schon erfasst"); assert.equal(again.filter(r => r.on).length, 2);
});
test("Doppelte: eigenes Häkchen bleibt beim Neuberechnen erhalten", () => {
  const S = freshState(0), I = imp([["19.12.2026", "-3,50", "A", ""]]), R = buildRows(S, I);
  R[0].on = false; markDups(S, I, R); assert.equal(R[0].on, false);
});
test("Umbuchung: Gegenkonto passt zum Text, lernbar, unbekannte Konten bleiben unerfasst", () => {
  const S = freshState(0), to = (p, z) => buildRows(S, imp([["19.12.2026", "-100", p, z]]))[0].to;
  assert.equal(to("Broker", "Wertpapier Kauf"), "depot"); assert.equal(to("Ich", "Umbuchung Tagesgeld"), "spar"); assert.equal(to("Bank", "Kreditkartenabrechnung"), "");
  learn(S, "out", "Muster Invest", "", "Umbuchung", "depot"); assert.equal(to("Muster Invest", ""), "depot");
  const I = imp([["19.12.2026", "100", "Ich", "Umbuchung Tagesgeld"]], "spar"), r = buildRows(S, I)[0]; assert.equal(r.to, "giro");
  const e = rowToEntry(S, I, r, 1); assert.equal(e.acc, "giro"); assert.equal(e.to, "spar");
});
test("Umbenennen: Stichwörter und Tagesrahmen bleiben erhalten, auch mehrfach und zurück", () => {
  const S = freshState(0); app.S = S;
  renameCat(S, "out", "Lebensmittel", "Supermarkt"); renameCat(S, "out", "Supermarkt", "Essen"); renameCat(S, "out", "Wohnen", "Miete");
  assert.equal(classify(S, "out", "REWE", "").cat, "Essen"); assert.equal(inDaily(S, "Miete"), false); assert.equal(inDaily(S, "Essen"), true);
  renameCat(S, "out", "Essen", "Lebensmittel"); assert.equal(classify(S, "out", "REWE", "").cat, "Lebensmittel");
});
test("Migration: früher umbenannte Kategorien werden wieder verknüpft", () => {
  const S = freshState(0); S.v = 2; delete S.kwNames;
  S.cats.out = S.cats.out.map(c => c === "Lebensmittel" ? "Supermarkt" : c); S.catMeta.Supermarkt = { c: 1, i: "cart" };
  migrate(S); assert.equal(S.v, 3); assert.equal(classify(S, "out", "REWE", "").cat, "Supermarkt");
});
test("Monatsschnitt teilt nur durch Monate mit Daten", () => {
  const S = freshState(0); S.entries = [E({ amount: 1, date: "2026-11-03" })];
  assert.equal(monthsWithData(S, "2026-12"), 2); assert.equal(monthsWithData(S, "2027-03"), 3); assert.equal(monthsWithData(S, "2026-10"), 1);
});
test("Uber Eats ist Restaurant, Uber bleibt Mobilität", () => {
  const S = freshState(0); assert.equal(classify(S, "out", "UBER EATS", "").cat, "Restaurant"); assert.equal(classify(S, "out", "UBER *TRIP", "").cat, "Mobilität");
});
test("Startseite: fehlende Fixkosten sind nur im laufenden Monat abgezogen", () => {
  const S = freshState(0); S.entries = [E({ cat: "Wohnen", amount: 85000, date: "2026-11-01", memo: "Miete", fix: true }), E({ type: "in", cat: "Gehalt", amount: 300000, date: "2026-12-01" })];
  assert.deepEqual(monthLeft(S, "2026-12", "2026-12-02"), { i: 300000, o: 0, openFix: 85000, left: 215000 });
  S.entries.push(E({ cat: "Wohnen", amount: 85000, date: "2026-12-03", payee: "Vermieter", imp: true }));
  assert.equal(monthLeft(S, "2026-12", "2026-12-04").openFix, 0); assert.equal(monthLeft(S, "2026-12", "2026-12-04").left, 215000);
  assert.equal(monthLeft(S, "2026-12", "2027-01-04").openFix, 0);
});
