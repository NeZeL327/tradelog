// Run: node --test src/lib/dayPreview.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Buffer } from "node:buffer";
import { build } from "esbuild";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis.window || { self: {}, top: {} };

async function load(entry) {
  const bundled = await build({
    entryPoints: [path.join(srcDir, entry)],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    alias: { "@": srcDir },
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
}

const pv = await load("lib/dayPreview.js");
const flow = await load("lib/dayFlow.js");

const trade = (id, pl, extra = {}) => ({
  id, account_id: "a1", date: "2026-12-03", status: "Closed", profit_loss: pl,
  outcome: pl > 0 ? "Win" : pl < 0 ? "Loss" : "Breakeven", ...extra,
});

const plan = {
  date: "2026-12-03",
  account_id: "a1",
  status: "closed",
  closed_at: "2026-12-03T21:00:00.000Z",
  sessions: ["nyam", "london"],
  mood_v2: { level: 3, note: "wyspany" },
  plan_sentence: "  Czekam na sweep Asia low i MSS  ",
  bias_levels: { EURUSD: { bias: "long", levels: "1.0850 / 1.0900" }, GBPUSD: { bias: null, levels: "" }, XAUUSD: { bias: "neutral", levels: "" } },
  parameters: { trade_limit: 2, max_risk_percent: 0.5 },
  limits: { daily_stop_percent: 1.5 },
  news_manual: [
    { time: "16:00", cur: "usd", name: "ISM", impact: "med" },
    { time: "14:30", cur: "USD", name: "NFP", impact: "high" },
    { time: "", cur: "", name: "" },
  ],
  session_notes: [
    { id: "b", text: "MSS na M5", created_at: "2026-12-03T10:05:00.000Z", edited_at: "2026-12-03T11:00:00.000Z" },
    { id: "a", text: "Sweep Asia low", created_at: "2026-12-03T07:40:00.000Z" },
    { id: "c", text: "   ", created_at: "2026-12-03T08:00:00.000Z" },
  ],
  live_entries: [
    { id: "e2", time: "11:10", symbol: "gbpusd", direction: "short", status: "loss", result_r: -1, created_at: "2026-12-03T10:10:00.000Z" },
    { id: "e1", time: "09:15", symbol: "EURUSD", direction: "long", status: "win", result_r: "2,5", risk_percent: 0.5, note: "FVG" },
    { id: "e3", time: "12:00", symbol: "XAUUSD", status: "open", result_r: 3 },
    { id: "e4", time: "12:30", symbol: "EURUSD", status: "be" },
  ],
  discipline_day: { score: 87, prep: 5, trade: 5, review: 3, total: 15 },
  post_session: { went_well: "Cierpliwość", improve_next: "" },
  plan_adherence: 4,
  day_tags: ["FOMO", "Wejście zgodne z planem"],
  promise: { tomorrow_rule: "Max 2 trade", acknowledged: true },
};

test("nagłówek: status, wynik, dyscyplina i nastrój", () => {
  const views = flow.dayTradesFor([trade("t1", 300, { entry_time: "09:20" }), trade("t2", -100, { entry_time: "11:12" })], "a1", "2026-12-03");
  const m = pv.dayPreviewModel(plan, views);
  assert.equal(m.date, "2026-12-03");
  assert.equal(m.closed, true);
  assert.deepEqual(m.stats, flow.statsOf(views)); // ten sam wynik co karta dnia
  assert.equal(m.stats.n, 2);
  assert.equal(m.stats.net, 200);
  assert.equal(m.score, 87);
  assert.deepEqual(m.mood, { label: "Dobrze", color: "#9ccf6a", note: "wyspany" });
  assert.equal(m.has.trades, true);
});

test("plan: sesje w kolejności dnia, bias tylko wypełniony, limity, newsy po godzinie", () => {
  const m = pv.dayPreviewModel(plan, []);
  assert.deepEqual(m.plan.sessions.map((s) => s.id), ["london", "nyam"]);
  assert.equal(m.plan.sentence, "Czekam na sweep Asia low i MSS");
  assert.deepEqual(m.plan.bias.map((b) => [b.pair, b.bias, b.levels]), [["EURUSD", "long", "1.0850 / 1.0900"], ["XAUUSD", "neutral", ""]]);
  assert.deepEqual(m.plan.limits, { tradeLimit: 2, riskPercent: 0.5, dailyStopPercent: 1.5 });
  assert.deepEqual(m.plan.news.map((n) => `${n.time} ${n.cur} ${n.name} ${n.impact}`), ["14:30 USD NFP high", "16:00 USD ISM med"]);
  assert.equal(m.has.plan, true);
});

test("notatki rosnąco po godzinie (czas polski), puste pominięte", () => {
  const m = pv.dayPreviewModel(plan, []);
  assert.deepEqual(m.notes.map((n) => [n.time, n.text, n.edited]), [["08:40", "Sweep Asia low", false], ["11:05", "MSS na M5", true]]);
});

test("wejścia: po godzinie, wynik R tylko dla zamkniętych, BE = 0R", () => {
  const m = pv.dayPreviewModel(plan, []);
  assert.deepEqual(m.entries.map((e) => [e.time, e.symbol, e.dir, e.status, e.resultR]), [
    ["09:15", "EURUSD", "L", "win", 2.5],
    ["11:10", "GBPUSD", "S", "loss", -1],
    ["12:00", "XAUUSD", "L", "open", null],
    ["12:30", "EURUSD", "L", "be", 0],
  ]);
  assert.equal(m.entries[0].statusLabel, "Zysk");
});

test("podsumowanie: wnioski, ocena planu, tagi dobre/złe, obietnica", () => {
  const m = pv.dayPreviewModel(plan, []);
  assert.deepEqual(m.summary, {
    wentWell: "Cierpliwość",
    improveNext: "",
    adherence: 4,
    tags: [{ label: "FOMO", good: false }, { label: "Wejście zgodne z planem", good: true }],
    tomorrowRule: "Max 2 trade",
  });
  assert.equal(m.has.summary, true);
});

test("pusty / niepełny plan: sekcje puste, bez błędów", () => {
  const m = pv.dayPreviewModel({ date: "2026-12-01", status: "active", bias_levels: null, session_notes: "x" }, undefined);
  assert.equal(m.closed, false);
  assert.equal(m.score, null);
  assert.equal(m.mood, null);
  assert.deepEqual(m.has, { plan: false, limits: false, notes: false, entries: false, trades: false, summary: false, sessionPlans: false });
  assert.equal(m.stats.n, 0);
  const legacy = pv.dayPreviewModel({ mapping_session: "ny" }, [], { dateIso: "2026-12-02" });
  assert.equal(legacy.date, "2026-12-02");
  assert.deepEqual(legacy.plan.sessions.map((s) => s.id), ["nyam"]);
});

test("plan osobno dla każdej sesji (session_plans)", () => {
  const m = pv.dayPreviewModel({
    ...plan,
    session_plans: {
      london: { bias_levels: { EURUSD: { bias: "long", levels: "PDH" } }, prep: { htf_bias: true, liquidity: true }, plan_sentence: "Londyn: sweep" },
      nyam: { bias_levels: { EURUSD: { bias: "short", levels: "" } }, prep: {}, plan_sentence: "" },
    },
  }, []);
  assert.equal(m.has.sessionPlans, true);
  assert.deepEqual(m.plan.sessionPlans.map((s) => [s.id, s.bias.map((b) => b.bias).join(), s.sentence, s.prepDone]), [
    ["london", "long", "Londyn: sweep", 2],
    ["nyam", "short", "", 0],
  ]);
  // stary dzień bez session_plans: pierwsza sesja = stare pola, druga pusta
  const old = pv.dayPreviewModel(plan, []);
  assert.equal(old.plan.sessionPlans[0].sentence, "Czekam na sweep Asia low i MSS");
  assert.deepEqual(old.plan.sessionPlans[1].bias, []);
});
