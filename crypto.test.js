import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { newDataKey, makeMeta, unlockPw, unlockRK, setPassword, encJSON, decJSON, genRK, fmtRK } from "./crypto.js";

const IT = 1000; // in Tests wenige Runden, damit es schnell geht

test("Verschlüsseln, entsperren mit Passwort und Wiederherstellungsschlüssel", async () => {
  const key = await newDataKey(), rk = genRK();
  assert.equal(rk.length, 32);
  const meta = await makeMeta(key, "richtig horse battery", rk, IT, IT);
  const blob = await encJSON({ a: 1, t: "Grüße" }, key);
  const k1 = await unlockPw(meta, "richtig horse battery");
  assert.deepEqual(await decJSON(blob, k1), { a: 1, t: "Grüße" });
  await assert.rejects(unlockPw(meta, "falsch"));
  const k2 = await unlockRK(meta, fmtRK(rk).toLowerCase().replace(/-/g, " "));
  assert.deepEqual(await decJSON(blob, k2), { a: 1, t: "Grüße" });
  const meta2 = await setPassword(meta, k2, "neues passwort 123", IT);
  assert.deepEqual(await decJSON(blob, await unlockPw(meta2, "neues passwort 123")), { a: 1, t: "Grüße" });
  await assert.rejects(unlockPw(meta2, "richtig horse battery"));
});
test("Manipulierte Daten werden erkannt", async () => {
  const key = await newDataKey(), blob = await encJSON({ x: 1 }, key);
  blob.ct[3] ^= 1;
  await assert.rejects(decJSON(blob, key));
});
test("Service Worker kennt alle App-Dateien (sonst fehlen sie offline)", () => {
  const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
  for (const f of readdirSync(new URL("./", import.meta.url)).filter(f => f.endsWith(".js") && !f.endsWith(".test.js") && f !== "sw.js")) assert.ok(sw.includes(`"./${f}"`), "fehlt in sw.js: " + f);
});
