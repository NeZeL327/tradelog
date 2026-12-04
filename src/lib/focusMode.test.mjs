// Run: node --test src/lib/focusMode.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis.window || { self: {}, top: {} };
async function load(entry) {
  const bundled = await build({ entryPoints: [path.join(srcDir, entry)], bundle: true, format: "esm", platform: "node", write: false, alias: { "@": srcDir }, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
}
const f = await load("lib/focusMode.js");
const s = await load("lib/daySessions.js");
const sessions = s.sessionsForDate("2026-12-03"); // zima: Londyn 09:00–17:30 (kz 08:00–11:00), NY AM 14:30–17:00 (kz 13:00–16:00)
const at = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

test("kill zone Londynu: ile zostało i postęp", () => {
  const st = f.focusStatus({ minutes: at("09:30"), sessions, ids: ["london", "nyam"] });
  assert.equal(st.kind, "kz");
  assert.equal(st.sessionId, "london");
  assert.equal(st.leftLabel, "1:30");
  assert.equal(st.progress, 0.5);
  assert.equal(st.next.id, "nyam");
});

test("sesja bez kill zone, czekanie na następną, po sesjach", () => {
  assert.equal(f.focusStatus({ minutes: at("12:00"), sessions, ids: ["london"] }).kind, "session");
  const wait = f.focusStatus({ minutes: at("07:00"), sessions, ids: ["nyam"] });
  assert.equal(wait.kind, "next");
  assert.equal(wait.sessionId, "nyam");
  assert.equal(wait.leftLabel, "7:30");
  assert.equal(f.focusStatus({ minutes: at("12:00"), sessions, ids: ["nyam"] }).leftLabel, "2:30");
  assert.equal(f.focusStatus({ minutes: at("23:30"), sessions, ids: ["london"] }).kind, "off");
  assert.equal(f.focusStatus({ minutes: at("16:40"), sessions, ids: ["nyam"] }).leftLabel, "20 min");
});

test("kill zone NY przed startem sesji NY: „potem” to kolejna sesja, nie ta sama", () => {
  const st = f.focusStatus({ minutes: at("14:10"), sessions, ids: ["london", "nyam", "nypm"] });
  assert.equal(st.sessionId, "nyam");
  assert.equal(st.next.id, "nypm");
  assert.equal(f.focusStatus({ minutes: at("14:10"), sessions, ids: ["nyam"] }).next, null);
});

test("zapas do stopu dziennego", () => {
  assert.deepEqual(f.stopRoom(1000, -250), { left: 750, used: 0.25 });
  assert.deepEqual(f.stopRoom(1000, 300), { left: 1000, used: 0 });
  assert.deepEqual(f.stopRoom(null, -10), { left: null, used: 0 });
});

test("przerwa po stracie: z dziennika i z wejścia „Strata”, kończy się po 15 min", () => {
  const views = [{ closed: true, net: -100, exitMinutes: at("10:05") }, { closed: true, net: 50, exitMinutes: at("10:20") }];
  let b = f.lossBreak({ views, nowMin: at("10:12") });
  assert.equal(b.active, true);
  assert.equal(b.leftLabel, "8 min");
  assert.equal(f.lossBreak({ views, nowMin: at("10:21") }).active, false);
  const entries = [{ status: "loss", updated_at: "x" }, { status: "win", updated_at: "y" }];
  b = f.lossBreak({ views: [], entries, nowMin: at("11:00"), minutesOfIso: (iso) => (iso === "x" ? at("10:50") : at("10:58")) });
  assert.equal(b.active, true);
  assert.equal(b.left, 5);
  // strata „w przyszłości” (inna godzina dnia) nie liczy się
  assert.equal(f.lossBreak({ views: [{ closed: true, net: -1, exitMinutes: at("12:00") }], nowMin: at("11:00") }).active, false);
});

test("światła wejścia: go / wait / stop", () => {
  const base = { newsAlert: null, trades: 0, limit: 2, stop: { left: 1000, used: 0 }, brk: { active: false }, hasBias: true, rulesDone: 5, rulesTotal: 5 };
  const kz = f.focusStatus({ minutes: at("09:30"), sessions, ids: ["london"] });
  assert.equal(f.entryGate({ ...base, status: kz }).level, "go");
  const ses = f.focusStatus({ minutes: at("12:00"), sessions, ids: ["london"] });
  assert.equal(f.entryGate({ ...base, status: ses }).level, "wait");
  const stop = f.entryGate({ ...base, status: kz, trades: 2 });
  assert.equal(stop.level, "stop");
  assert.equal(stop.reason, "Limit 2 transakcji osiągnięty");
  assert.equal(f.entryGate({ ...base, status: kz, brk: { active: true, leftLabel: "9 min" } }).reason, "Przerwa po stracie · 9 min");
  assert.equal(f.entryGate({ ...base, status: kz, hasBias: false }).level, "wait");
  assert.equal(f.entryGate({ ...base, status: kz, stop: { left: 0, used: 1 } }).level, "stop");
});
