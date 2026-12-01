import { test } from "node:test";
import assert from "node:assert/strict";
import { freshState } from "../js/store.js";
import { decodeBytes, parseCSV, findHeader, guessMap, buildRows, classify, ruleKey, learn, rowToEntry } from "../js/importer.js";
import { parseNum, parseDate } from "../js/util.js";

const SPK = `"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"Betrag";"Waehrung";"Info"
"DE1";"28.11.26";"28.11.26";"KARTENZAHLUNG";"REWE SAGT DANKE 1234";"REWE Markt GmbH";"DE9";"-45,67";"EUR";"Umsatz gebucht"
"DE1";"27.11.26";"27.11.26";"GUTSCHR. UEBERWEISUNG";"Gehalt November";"Firma XY GmbH";"DE9";"3.210,00";"EUR";"Umsatz gebucht"
"DE1";"26.11.26";"26.11.26";"LASTSCHRIFT";"Netflix.com";"PayPal Europe";"DE9";"-13,99";"EUR";"Umsatz gebucht"
"DE1";"25.11.26";"25.11.26";"UEBERWEISUNG";"Umbuchung Tagesgeld";"Max Muster";"DE9";"-500,00";"EUR";"Umsatz gebucht"
"DE1";"30.11.26";"30.11.26";"KARTENZAHLUNG";"Hofladen Meier";"Hofladen Meier";"DE9";"-12,00";"EUR";"Umsatz vorgemerkt"`;

const DKB_LIKE = `"Kontostand vom 01.12.2026:";"1.234,56 EUR"
""
"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"Betrag (€)"
"";"30.11.26";"Vorgemerkt";"Ich";"Aral Tankstelle";"Tanken";"Ausgang";"-70,00"
"29.11.26";"29.11.26";"Gebucht";"Ich";"Stadtwerke";"Abschlag Strom";"Ausgang";"-80,00"`;

const SH = `Buchungstag;Empfänger;Verwendungszweck;Betrag;Soll/Haben
01.11.2026;Vermieter Schulz;Miete November;850,00;S
02.11.2026;Firma XY;Gehalt;3210,00;H`;

function prep(text, S, acc = "giro") {
  const rows = parseCSV(text), hi = findHeader(rows), headers = rows[hi];
  const imp = { acc, headers, body: rows.slice(hi + 1).filter(r => r.length > 1), map: guessMap(headers) };
  imp.rows = buildRows(S, imp); return imp;
}

test("Zahlen und Datumsformate", () => {
  assert.equal(parseNum("1.234,56"), 1234.56); assert.equal(parseNum("-1234.56"), -1234.56); assert.equal(parseNum("−12,5 €"), -12.5); assert.equal(parseNum("12,00-"), -12); assert.equal(parseNum("25.000"), 25000); assert.equal(parseNum("1.234.567"), 1234567); assert.equal(parseNum("12.5"), 12.5);
  assert.equal(parseDate("28.11.26"), "2026-11-28"); assert.equal(parseDate("2026-11-28"), "2026-11-28"); assert.equal(parseDate("1.2.2026"), "2026-02-01");
});
test("Windows-1252 wird erkannt", () => {
  const bytes = Uint8Array.from([0x42, 0xfc, 0x72, 0x6f]); // "Büro"
  assert.equal(decodeBytes(bytes.buffer), "Büro");
});
test("Sparkassen-Format: Spalten, Zuordnung, Umbuchung, vorgemerkt", () => {
  const S = freshState(0), imp = prep(SPK, S);
  assert.equal(imp.rows.length, 5);
  const by = Object.fromEntries(imp.rows.map(r => [r.payee, r]));
  assert.equal(by["REWE Markt GmbH"].cat, "Lebensmittel");
  assert.equal(by["Firma XY GmbH"].cat, "Gehalt");
  assert.equal(by["PayPal Europe"].cat, "Abos & Verträge");
  assert.equal(by["Max Muster"].cat, "Umbuchung");
  assert.equal(by["Hofladen Meier"].pending, true);
  assert.equal(by["Hofladen Meier"].on, false);
  const tr = rowToEntry(S, imp, by["Max Muster"], 1);
  assert.equal(tr.type, "tr"); assert.equal(tr.acc, "giro"); assert.equal(tr.to, "spar");
});
test("DKB-ähnlich: Vorspann, vorgemerkte Zeile ohne Buchungsdatum", () => {
  const S = freshState(0), imp = prep(DKB_LIKE, S);
  assert.equal(imp.rows.length, 2);
  const tank = imp.rows.find(r => r.payee === "Ich" || r.purpose === "Tanken");
  assert.ok(tank.pending);
});
test("Soll/Haben-Kennzeichen", () => {
  const S = freshState(0), imp = prep(SH, S);
  const miete = imp.rows.find(r => r.purpose.includes("Miete")), geh = imp.rows.find(r => r.purpose === "Gehalt");
  assert.equal(miete.type, "out"); assert.equal(miete.cat, "Wohnen");
  assert.equal(geh.type, "in"); assert.equal(geh.cat, "Gehalt");
});
test("Doppelte werden beim zweiten Import erkannt", () => {
  const S = freshState(0), imp = prep(SPK, S);
  for (const r of imp.rows.filter(r => r.on)) S.entries.push(rowToEntry(S, imp, r, 1));
  const again = prep(SPK, S);
  assert.equal(again.rows.filter(r => r.on).length, 0);
});
test("Regeln: lernen und anwenden, neueste zuerst, PayPal fällt auf Verwendungszweck zurück", () => {
  const S = freshState(0);
  assert.equal(ruleKey("Hofladen Meier", "x"), "hofladen meier");
  assert.equal(ruleKey("PayPal Europe S.a.r.l.", "Spotify AB 12345"), "spotify ab");
  assert.equal(learn(S, "out", "Hofladen Meier", "", "Lebensmittel"), "hofladen meier");
  assert.equal(classify(S, "out", "Hofladen Meier", "Einkauf").cat, "Lebensmittel");
  learn(S, "out", "Hofladen Meier", "", "Restaurant");
  assert.equal(S.rules.length, 1);
  assert.equal(classify(S, "out", "Hofladen Meier", "").cat, "Restaurant");
  assert.equal(classify(S, "out", "Unbekannt GmbH", "").how, "offen");
});
