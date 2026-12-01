import { test } from "node:test";
import assert from "node:assert/strict";
import { freshState, migrate } from "../js/store.js";
import { balanceAt, balance, netWorth, depotInfo, budgetSummary, carry, freeToday, spentBy, balanceSheet, sums, inMonth } from "../js/calc.js";

const E = (o) => ({ id: Math.random().toString(36).slice(2), created: 1, memo: "", ...o });
function base() {
  const S = freshState(0);
  S.accounts[0].start = 100000; S.accounts[0].startDate = "2026-11-15"; S.accounts[0].startAt = 1000;
  return S;
}

test("Kontostand: Startsaldo am Stichtag, frühere Buchungen werden zurückgerechnet", () => {
  const S = base(), g = S.accounts[0];
  S.entries.push(E({ type: "out", acc: "giro", amount: 2000, cat: "Lebensmittel", date: "2026-11-10" }));
  S.entries.push(E({ type: "out", acc: "giro", amount: 500, cat: "Lebensmittel", date: "2026-11-20" }));
  assert.equal(balance(S, g), 99500);
  assert.equal(balanceAt(S, g, "2026-11-15"), 100000);
  assert.equal(balanceAt(S, g, "2026-11-09"), 102000);
});
test("Kontostand: Buchung am Stichtag zählt nur, wenn sie nach dem Eintragen des Startsaldos erfasst wurde", () => {
  const S = base(), g = S.accounts[0];
  S.entries.push(E({ type: "out", acc: "giro", amount: 300, cat: "X", date: "2026-11-15", created: 500 }));
  S.entries.push(E({ type: "out", acc: "giro", amount: 700, cat: "X", date: "2026-11-15", created: 2000 }));
  assert.equal(balance(S, g), 99300);
});
test("Migrierte Konten ohne Stichtag: Startsaldo gilt vor allen Buchungen", () => {
  const S = migrate({ v: 1, entries: [E({ type: "in", acc: "giro", amount: 5000, cat: "Gehalt", date: "2026-01-01" })], accounts: [{ id: "giro", name: "Girokonto", kind: "giro", start: 1000 }], cats: { out: [], in: ["Gehalt"] }, rules: [], budgets: {} });
  assert.equal(balance(S, S.accounts[0]), 6000);
  assert.ok(S.accounts.some(a => a.kind === "depot"));
});
test("Umbuchung verschiebt Geld zwischen Konten, Vermögen bleibt gleich", () => {
  const S = base();
  const before = netWorth(S);
  S.entries.push(E({ type: "tr", acc: "giro", to: "spar", amount: 50000, cat: "Umbuchung", date: "2026-11-20" }));
  assert.equal(netWorth(S), before);
  assert.equal(balance(S, S.accounts[1]), 50000);
  assert.deepEqual(sums(S.entries), { i: 0, o: 0, s: 0 });
});
test("Depot: Wert aus Eintrag + spätere Einzahlungen, Kursgewinn getrennt", () => {
  const S = base(), d = S.accounts[2];
  d.start = 1000000; d.startDate = "2026-10-01"; d.startAt = 1;
  S.entries.push(E({ type: "tr", acc: "giro", to: "depot", amount: 20000, cat: "Umbuchung", date: "2026-10-15" }));
  d.snaps.push({ d: "2026-10-31", v: 1050000 });
  S.entries.push(E({ type: "tr", acc: "giro", to: "depot", amount: 20000, cat: "Umbuchung", date: "2026-11-15" }));
  const di = depotInfo(S, d);
  assert.equal(di.value, 1070000);
  assert.equal(di.invested, 1040000);
  assert.equal(di.gain, 30000);
  assert.equal(balanceAt(S, d, "2026-10-20"), 1020000);
});
test("Aufgeteilte Buchungen zählen anteilig in Kategorien", () => {
  const S = base();
  S.entries.push(E({ type: "out", acc: "giro", amount: 10000, cat: "Aufgeteilt", splits: [{ cat: "Lebensmittel", amount: 6000 }, { cat: "Drogerie", amount: 4000 }], date: "2026-11-20" }));
  assert.deepEqual(spentBy(S, "2026-11"), { Lebensmittel: 6000, Drogerie: 4000 });
});
test("Budgets: Ausnahme für einen Monat und Übertrag", () => {
  const S = base();
  S.budgets.Lebensmittel = 40000;
  S.budgetOv["2026-12"] = { Lebensmittel: 50000 };
  S.rollover.Lebensmittel = "2026-10";
  S.entries.push(E({ type: "out", acc: "giro", amount: 30000, cat: "Lebensmittel", date: "2026-10-05" }));
  S.entries.push(E({ type: "out", acc: "giro", amount: 45000, cat: "Lebensmittel", date: "2026-11-05" }));
  assert.equal(carry(S, "2026-11", "Lebensmittel"), 10000);
  assert.equal(carry(S, "2026-12", "Lebensmittel"), 5000);
  const bs = budgetSummary(S, "2026-12");
  assert.equal(bs.cats[0].avail, 55000);
});
test("Heute noch frei: Rest durch verbleibende Tage minus heutige Ausgaben", () => {
  const S = base();
  S.budgets.Lebensmittel = 31000;
  S.entries.push(E({ type: "out", acc: "giro", amount: 10000, cat: "Lebensmittel", date: "2026-12-05" }));
  S.entries.push(E({ type: "out", acc: "giro", amount: 1000, cat: "Lebensmittel", date: "2026-12-11" }));
  const f = freeToday(S, "2026-12-11");
  assert.equal(f.daysLeft, 21);
  assert.equal(f.free, 1000 - 1000);
  assert.equal(f.rest, 20000);
  S.budgets.Wohnen = 85000;
  assert.equal(freeToday(S, "2026-12-11").rest, 20000, "Fixkosten wie Miete zählen standardmäßig nicht zum Tagesrahmen");
  S.daily.Wohnen = true;
  assert.equal(freeToday(S, "2026-12-11").rest, 105000);
});
test("Vermögensverlauf beginnt beim ersten echten Datenpunkt", async () => {
  const { netWorthSeries } = await import("../js/calc.js");
  const S = base();
  S.entries.push(E({ type: "in", acc: "giro", amount: 1000, cat: "Gehalt", date: "2026-10-03" }));
  const ser = netWorthSeries(S, "2026-12", 12);
  assert.deepEqual(ser.map(x => x.ym), ["2026-10", "2026-11", "2026-12"]);
});
test("Gesamtbilanz seit erster Buchung", () => {
  const S = base();
  S.entries.push(E({ type: "in", acc: "giro", amount: 300000, cat: "Gehalt", date: "2026-11-27" }));
  S.entries.push(E({ type: "out", acc: "giro", amount: 100000, cat: "Wohnen", date: "2026-11-28" }));
  const b = balanceSheet(S, "2026-12-01");
  assert.equal(b.from, "2026-11-27"); assert.equal(b.s, 200000); assert.equal(Math.round(b.rate * 100), 67);
  assert.equal(b.nwNow - b.nwStart, 200000);
  assert.equal(inMonth(S, "2026-11").length, 2);
});
