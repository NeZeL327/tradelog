// Run: node --test src/lib/dayNotes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundled = await build({
  entryPoints: [path.join(srcDir, "lib/dayNotes.js")],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  alias: { "@": srcDir },
  logLevel: "silent",
});
const d = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);

// 4.12.2026 10:15 w Warszawie (CET = UTC+1)
const now = new Date("2026-12-04T09:15:00Z");

test("godziny: normalizacja, ISO w czasie polskim i z powrotem", () => {
  assert.equal(d.normalizeHhmm("9:05"), "09:05");
  assert.equal(d.normalizeHhmm("24:00"), "");
  assert.equal(d.normalizeHhmm("ab"), "");
  assert.equal(d.hhmmToIso("2026-12-04", "14:30"), "2026-12-04T13:30:00.000Z");
  assert.equal(d.hhmmToIso("2026-07-01", "14:30"), "2026-07-01T12:30:00.000Z"); // czas letni
  assert.equal(d.hhmmOfIso("2026-12-04T13:30:00.000Z", "2026-12-04"), "14:30");
  assert.equal(d.hhmmToIso("zła", "14:30"), null);
});

test("domyślna godzina: dziś teraz, inny dzień 12:00", () => {
  assert.equal(d.defaultEntryTime("2026-12-04", now), "10:15");
  assert.equal(d.defaultEntryTime("2026-12-01", now), "12:00");
  assert.equal(d.stampFor("2026-12-04", "", now), now.toISOString());
  assert.equal(d.stampFor("2026-12-01", "", now), "2026-12-01T11:00:00.000Z");
  assert.equal(d.stampFor("2026-12-01", "08:00", now), "2026-12-01T07:00:00.000Z");
});

test("notatki: dodanie z godziną, edycja tekstu i godziny, usuwanie, sortowanie", () => {
  assert.equal(d.makeNote("  ", { dateIso: "2026-12-04", now }), null);
  const a = d.makeNote("Sweep Asia low", { dateIso: "2026-12-04", hhmm: "08:40", now });
  assert.equal(a.created_at, "2026-12-04T07:40:00.000Z");
  const b = d.makeNote("MSS", { dateIso: "2026-12-04", now });
  let list = [b, a];
  assert.deepEqual(d.sortByTime(list).map((n) => n.text), ["Sweep Asia low", "MSS"]);
  list = d.editNote(list, a, { text: "Sweep Asia low + FVG", hhmm: "11:05", dateIso: "2026-12-04", now });
  const edited = list.find((n) => n.id === a.id);
  assert.equal(edited.text, "Sweep Asia low + FVG");
  assert.equal(edited.created_at, "2026-12-04T10:05:00.000Z");
  assert.equal(edited.edited_at, now.toISOString());
  // pusty tekst nie kasuje notatki, zła godzina nie zmienia czasu
  list = d.editNote(list, a, { text: "", hhmm: "99:99", dateIso: "2026-12-04", now });
  assert.equal(list.find((n) => n.id === a.id).text, "Sweep Asia low + FVG");
  assert.equal(list.find((n) => n.id === a.id).created_at, "2026-12-04T10:05:00.000Z");
  // stara notatka bez id: edycja po referencji i nadanie id
  const legacy = { text: "stara", created_at: "2026-12-04T08:00:00.000Z" };
  const out = d.editNote([legacy], legacy, { text: "nowa", dateIso: "2026-12-04", now });
  assert.equal(out[0].text, "nowa");
  assert.ok(out[0].id);
  assert.equal(d.removeFrom(list, a).length, 1);
  assert.equal(d.removeFrom([legacy], legacy).length, 0);
});

test("wejścia: tworzenie, zamknięcie z wynikiem, anulowanie, podsumowanie", () => {
  assert.equal(d.makeEntry({ symbol: " " }, { dateIso: "2026-12-04", now }), null);
  const e = d.makeEntry({ symbol: "eurusd", direction: "short", time: "09:12", risk_percent: "0,5", note: "MSS" }, { dateIso: "2026-12-04", now });
  assert.equal(e.symbol, "EURUSD");
  assert.equal(e.direction, "short");
  assert.equal(e.risk_percent, 0.5);
  assert.equal(e.time, "09:12");
  assert.equal(e.status, "open");
  assert.equal(e.result_r, null);
  assert.equal(e.created_at, "2026-12-04T08:12:00.000Z");
  assert.equal(Object.values(e).includes(undefined), false);
  let list = [e, d.makeEntry({ symbol: "XAUUSD", time: "10:00" }, { dateIso: "2026-12-04", now })];
  list = d.editEntry(list, e, { status: "win", result_r: "2.4", time: "09:20" }, { dateIso: "2026-12-04", now });
  assert.equal(list[0].result_r, 2.4);
  assert.equal(list[0].time, "09:20");
  assert.equal(list[0].created_at, "2026-12-04T08:20:00.000Z");
  list = d.editEntry(list, list[1], { status: "cancelled", result_r: "5" }, { dateIso: "2026-12-04", now });
  assert.equal(list[1].result_r, null);
  assert.deepEqual(d.entriesSummary(list), { count: 1, open: 0, closed: 1, r: 2.4 });
  assert.equal(d.editEntry(list, list[0], { status: "be", result_r: "" }, { dateIso: "2026-12-04", now })[0].result_r, 0);
  assert.equal(d.editEntry(list, list[0], { status: "open" }, { dateIso: "2026-12-04", now })[0].result_r, null);
});
