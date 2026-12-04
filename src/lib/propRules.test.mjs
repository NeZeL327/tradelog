// Run: node --test src/lib/propRules.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis.window || { self: {}, top: {} };

const bundled = await build({
  entryPoints: [path.join(srcDir, "lib/propRules.js")],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  alias: { "@": srcDir },
  logLevel: "silent",
});
const p = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
const propDay = await import("./propDay.js");

const account = {
  id: "a1",
  initial_balance: 10000,
  max_daily_loss_percent: 5,
  max_account_loss: 10,
  profit_target: 1000,
};
const trade = (id, date, pl, extra = {}) => ({ id, date, status: "Closed", profit_loss: pl, account_id: "a1", ...extra });
const today = new Date(2026, 9, 30, 12); // 30.10.2026

test("brak transakcji: limity są, zużycie 0, krzywa tylko ze startem, brak dni", () => {
  const s = p.computePropStatus(account, [], { today });
  assert.equal(s.tradingDays, 0);
  assert.equal(s.netPL, 0);
  assert.equal(s.daily.limit, 500);
  assert.equal(s.daily.todayUsed, 0);
  assert.equal(s.daily.worstDay, null);
  assert.equal(s.total.remaining, 1000);
  assert.equal(s.total.used, 0);
  assert.equal(s.target.progress, 0);
  assert.equal(s.consistency.share, null);
  assert.deepEqual(s.curve, [{ key: "start", equity: 10000 }]);
});

test("brak kapitału lub limitów: null zamiast 0, bez dzielenia przez zero", () => {
  const s = p.computePropStatus({ id: "a1", initial_balance: 0, max_daily_loss_percent: 5 }, [trade(1, "2026-10-30", -100)], { today });
  assert.equal(s.initial, null);
  assert.equal(s.daily, null);
  assert.equal(s.total, null);
  assert.equal(s.equity, null);
  assert.equal(s.hasLimits, false);
  const noLimits = p.computePropStatus({ id: "a1", initial_balance: 5000 }, [], { today });
  assert.equal(noLimits.daily, null);
  assert.equal(noLimits.target, null);
});

test("jedna transakcja dziś: zużycie dzisiaj i najgorszy dzień", () => {
  const s = p.computePropStatus(account, [trade(1, "2026-10-30T09:15:00", -200)], { today });
  assert.equal(s.daily.todayLoss, 200);
  assert.equal(s.daily.todayUsed, 0.4);
  assert.deepEqual(s.daily.worstDay, { key: "2026-10-30", pl: -200 });
  assert.equal(p.limitTone(s.daily.todayUsed), "ok");
  assert.equal(s.tradingDays, 1);
});

test("wiele dni: najgorszy dzień, bufor łączny, cel i spójność", () => {
  const trades = [
    trade(1, "2026-10-27", 600),
    trade(2, "2026-10-28", -450),
    trade(3, "2026-10-28", -30),
    trade(4, "2026-10-29", 300),
    trade(5, "2026-10-30", 100),
    trade(6, "2026-10-30", 0, { status: "Open" }), // otwarta — nie liczy się
  ];
  const s = p.computePropStatus(account, trades, { today });
  assert.equal(s.netPL, 520);
  assert.equal(s.equity, 10520);
  assert.deepEqual(s.daily.worstDay, { key: "2026-10-28", pl: -480 });
  assert.equal(s.daily.worstUsed, 0.96);
  assert.equal(p.limitTone(s.daily.worstUsed), "danger");
  assert.equal(s.daily.todayUsed, 0);
  assert.equal(s.total.floor, 9000);
  assert.equal(s.total.remaining, 1520);
  assert.equal(s.total.remainingPct, 15.2);
  assert.equal(s.total.used, 0);
  assert.equal(s.target.progress, 0.52);
  assert.equal(s.target.remaining, 480);
  assert.deepEqual(s.consistency.bestDay, { key: "2026-10-27", pl: 600 });
  assert.equal(Math.round(s.consistency.share * 1000) / 1000, 1.154);
  assert.equal(s.tradingDays, 4);
  assert.equal(s.curve.at(-1).equity, 10520);
});

test("ujemny kapitał: bufor ujemny, zużycie > 100%, cel 0%", () => {
  const s = p.computePropStatus(account, [trade(1, "2026-10-20", -12000)], { today });
  assert.equal(s.equity, -2000);
  assert.equal(s.total.remaining, -11000);
  assert.equal(s.total.used, 12);
  assert.equal(p.limitTone(s.total.used), "danger");
  assert.equal(s.target.progress, 0);
  assert.equal(s.consistency.share, null);
});

test("wiele kont: liczy tylko transakcje tego konta", () => {
  const trades = [trade(1, "2026-10-30", -100), trade(2, "2026-10-30", -400, { account_id: "a2" })];
  const s = p.computePropStatus(account, trades, { today });
  assert.equal(s.daily.todayLoss, 100);
  assert.equal(s.tradingDays, 1);
});

test("progi koloru i daty z Firestore", () => {
  assert.equal(p.limitTone(0.7), "ok");
  assert.equal(p.limitTone(0.71), "warn");
  assert.equal(p.limitTone(0.91), "danger");
  assert.equal(p.limitTone(null), null);
  const s = p.computePropStatus(
    { ...account, updatedAt: { seconds: 1761800000 } },
    [trade(1, "2026-10-30", 10, { createdAt: "2026-10-30T10:00:00Z" })],
    { today }
  );
  assert.equal(s.lastChange.toISOString(), "2026-10-30T10:00:00.000Z");
});

test("kalkulator: czy ryzyko zmieści się w limicie dziennym", () => {
  const s = p.computePropStatus(account, [trade(1, "2026-10-30", -300)], { today });
  const ok = p.dailyLimitFit(s, 100);
  assert.deepEqual(ok, { riskPctOfAccount: 1, left: 200, fits: true, usedAfter: 0.8 });
  assert.equal(p.dailyLimitFit(s, 250).fits, false);
  assert.equal(p.dailyLimitFit(s, 0), null);
  assert.equal(p.dailyLimitFit(p.computePropStatus({ id: "a1", initial_balance: 5000 }, [], { today }), 100), null);
});

// ─── Strażnik ────────────────────────────────────────────────────────────────

test("strażnik: brak limitów → null, ton none", () => {
  const g = p.guardStatus({ balance: 10000, dayNet: -100, totalNet: -100, oneR: 100 });
  assert.equal(g.daily, null);
  assert.equal(g.total, null);
  assert.equal(g.left, null);
  assert.equal(g.lossesLeft, null);
  assert.equal(g.hasLimits, false);
  assert.equal(p.guardTone(g), "none");
  assert.equal(p.guardStatus({ balance: 0, maxDailyLossPercent: 5 }).daily, null);
});

test("strażnik: brak 1R → lossesLeft null, ton noR", () => {
  const g = p.guardStatus({ balance: 10000, dayNet: -200, maxDailyLossPercent: 5 });
  assert.equal(g.daily.left, 300);
  assert.equal(g.lossesLeft, null);
  assert.equal(p.guardTone(g), "noR");
  assert.equal(p.guardTone(p.guardStatus({ balance: 10000, maxDailyLossPercent: 5, oneR: 0 })), "noR");
});

test("strażnik: limit dzienny bliżej niż całkowity, liczba strat", () => {
  const g = p.guardStatus({ balance: 10000, dayNet: -200, totalNet: 300, maxDailyLossPercent: 5, maxAccountLossPercent: 10, oneR: 100 });
  assert.equal(g.daily.limit, 500);
  assert.equal(g.daily.left, 300);
  assert.equal(g.daily.ratio, 0.4);
  assert.equal(g.total.left, 1300);
  assert.equal(g.total.ratio, 0);
  assert.equal(g.left, 300);
  assert.equal(g.nearest, "daily");
  assert.equal(g.lossesLeft, 3);
  assert.equal(p.guardTone(g), "ok");
});

test("strażnik: limit całkowity bliżej, 1–2 straty = ostrzeżenie", () => {
  const g = p.guardStatus({ balance: 10000, dayNet: 0, totalNet: -850, maxDailyLossPercent: 5, maxAccountLossPercent: 10, oneR: 100 });
  assert.equal(g.total.left, 150);
  assert.equal(g.nearest, "total");
  assert.equal(g.lossesLeft, 1);
  assert.equal(p.guardTone(g), "warn");
});

test("strażnik: limit przekroczony i wartości ujemne → zapas 0, stop", () => {
  const g = p.guardStatus({ balance: 10000, dayNet: -700, totalNet: -1500, maxDailyLossPercent: 5, maxAccountLossPercent: 10, oneR: 100 });
  assert.equal(g.daily.left, 0);
  assert.equal(g.daily.breached, true);
  assert.equal(g.daily.ratio, 1.4);
  assert.equal(g.total.left, 0);
  assert.equal(g.total.breached, true);
  assert.equal(g.lossesLeft, 0);
  assert.equal(p.guardTone(g), "stop");
  // zapas mniejszy niż 1R
  assert.equal(p.guardTone(p.guardStatus({ balance: 10000, dayNet: -450, maxDailyLossPercent: 5, oneR: 100 })), "stop");
  // zysk dnia nie zwiększa limitu dziennego
  assert.equal(p.guardStatus({ balance: 10000, dayNet: 400, maxDailyLossPercent: 5 }).daily.left, 500);
});

test("strażnik z konta: identyczny limit dzienny co dotychczasowa karta, całkowity jak computePropStatus", () => {
  const trades = [trade(1, "2026-10-28", -300), trade(2, "2026-10-30", -120), trade(3, "2026-10-30", -80), trade(4, "2026-10-31", -999)];
  const g = p.accountGuard(account, trades, { dayKey: "2026-10-30", dayNet: -200, oneR: 100 });
  // dotychczas: propMoney = 10000*5% = 500, wolne = max(0, 500 - 200)
  assert.equal(g.daily.left, 300);
  assert.equal(g.daily.ratio, 0.4);
  // całkowity do końca 30.10: −500 → zapas 1000 − 500
  const s = p.computePropStatus(account, trades.slice(0, 3), { today });
  assert.equal(g.total.left, s.total.remaining);
  assert.equal(g.lossesLeft, 3);
  // bez dayNet liczy z transakcji tego dnia
  assert.equal(p.accountGuard(account, trades, { dayKey: "2026-10-30" }).daily.used, 200);
  // konto bez kapitału początkowego: kapitał aktualny
  assert.equal(p.guardBalance({ current_balance: "5000" }), 5000);
});

test("odmiana: 1 strata, 2–4 straty, 5+ strat, 12–14 strat", () => {
  assert.equal(p.lossWordKey(1), "guardLossOne");
  assert.equal(p.lossWordKey(2), "guardLossFew");
  assert.equal(p.lossWordKey(5), "guardLossMany");
  assert.equal(p.lossWordKey(12), "guardLossMany");
  assert.equal(p.lossWordKey(22), "guardLossFew");
  assert.equal(p.lossWordKey(0), "guardLossMany");
});

// ─── Prawdziwy P&L ───────────────────────────────────────────────────────────

test("prawdziwy P&L: koszty odejmowane, wypłaty dodawane, inna waluta pomijana", () => {
  const costs = [
    { type: "challenge", amount: 99, currency: "USD" },
    { type: "reset", amount: 79, currency: "USD" },
    { type: "fee", amount: "5.5" },
    { type: "payout", amount: 400, currency: "USD" },
    { type: "challenge", amount: 300, currency: "EUR" },
    { type: "reset", amount: 0, currency: "USD" },
  ];
  assert.deepEqual(p.trueNetPL({ accountNet: 250, costs, currency: "USD" }), {
    pnl: 250, costs: 183.5, payouts: 400, trueNet: 466.5, skipped: 1,
  });
  assert.deepEqual(p.trueNetPL({ accountNet: -120 }), { pnl: -120, costs: 0, payouts: 0, trueNet: -120, skipped: 0 });
  assert.equal(p.trueNetPL({ accountNet: 0, costs: [{ type: "challenge", amount: -50 }] }).trueNet, -50);
});

test("prawdziwy P&L grupy: suma wszystkich faz, waluty mieszane oznaczone", () => {
  const accounts = [
    { id: "a1", currency: "USD", initial_balance: 10000, prop_costs: [{ type: "challenge", amount: 100 }] },
    { id: "a2", currency: "USD", initial_balance: 10000, challenge_group_id: "a1", prop_costs: [{ type: "reset", amount: 50 }] },
    { id: "a3", currency: "USD", initial_balance: 10000, challenge_group_id: "a1", prop_costs: [{ type: "payout", amount: 500 }] },
    { id: "x", currency: "EUR", initial_balance: 10000, prop_costs: [{ type: "fee", amount: 10 }] },
  ];
  const trades = [trade(1, "2026-10-01", 300), trade(2, "2026-10-02", -200, { account_id: "a2" }), trade(3, "2026-10-03", 50, { account_id: "x" })];
  const g = p.groupTrueNet(accounts, trades, "a1");
  assert.equal(g.count, 3);
  assert.equal(g.pnl, 100);
  assert.equal(g.costs, 150);
  assert.equal(g.payouts, 500);
  assert.equal(g.trueNet, 450);
  assert.equal(g.mixed, false);
  assert.equal(p.groupTrueNet(accounts, trades, "").count, 0);
  assert.equal(p.sumTrueNet(accounts, trades).mixed, true);
});

// ─── Etap 4: typy drawdownu, baza limitu dziennego, dzień firmy ───────────────

const ddAccount = { id: "a1", initial_balance: 10000, max_account_loss: 10, max_daily_loss_percent: 5 };
const dayTrades = [
  trade(1, "2026-10-27", 800, { exit_time: "10:00" }),
  trade(2, "2026-10-27", -300, { exit_time: "15:00" }), // szczyt w trakcie dnia 10800, koniec dnia 10500
  trade(3, "2026-10-28", 200, { exit_time: "11:00" }),  // koniec dnia 10700
  trade(4, "2026-10-29", -400, { exit_time: "09:00" }), // dziś
];

test("drawdown static: próg od kapitału początkowego (jak dotąd)", () => {
  const g = p.accountGuard(ddAccount, dayTrades, { dayKey: "2026-10-29" });
  assert.equal(g.total.type, "static");
  assert.equal(g.total.floor, 9000);
  assert.equal(g.total.equity, 10300);
  assert.equal(g.total.left, 1300);
  assert.equal(g.total.ratio, 0);
});

test("drawdown trailing: od najwyższego salda z transakcji", () => {
  const g = p.accountGuard({ ...ddAccount, drawdown_type: "trailing" }, dayTrades, { dayKey: "2026-10-29" });
  assert.equal(g.total.peak, 10800);
  assert.equal(g.total.floor, 9800);
  assert.equal(g.total.left, 500);
  assert.equal(g.total.ratio, 0.5);
});

test("drawdown trailing: próg zatrzymuje się na saldzie początkowym", () => {
  const big = [trade(1, "2026-10-27", 2500, { exit_time: "10:00" }), trade(2, "2026-10-28", -600, { exit_time: "10:00" })];
  const g = p.accountGuard({ ...ddAccount, drawdown_type: "trailing" }, big, { dayKey: "2026-10-28" });
  assert.equal(g.total.peak, 12500);
  assert.equal(g.total.floor, 10000);
  assert.equal(g.total.left, 1900);
  assert.equal(g.total.ratio, 0);
});

test("drawdown EOD trailing: szczyt tylko z sald na koniec dnia (bez dziś)", () => {
  const g = p.accountGuard({ ...ddAccount, drawdown_type: "eod_trailing" }, dayTrades, { dayKey: "2026-10-29" });
  assert.equal(g.total.peak, 10700);
  assert.equal(g.total.floor, 9700);
  assert.equal(g.total.left, 600);
  // brak historii → szczyt = kapitał
  assert.equal(p.accountGuard({ ...ddAccount, drawdown_type: "eod_trailing" }, [], { dayKey: "2026-10-29" }).total.floor, 9000);
});

test("limit dzienny od salda na początek dnia", () => {
  const g = p.accountGuard({ ...ddAccount, daily_loss_base: "day_start_balance" }, dayTrades, { dayKey: "2026-10-29" });
  // saldo na start 29.10 = 10700 → 5% = 535; strata dnia 400
  assert.equal(g.daily.limit, 535);
  assert.equal(g.daily.left, 135);
  // domyślnie od kapitału początkowego
  assert.equal(p.accountGuard(ddAccount, dayTrades, { dayKey: "2026-10-29" }).daily.limit, 500);
});

test("dzień firmy: reset 00:00 Praga = dzień kalendarzowy; reset 17:00 NY przesuwa wieczór na kolejny dzień", () => {
  const d = propDay;
  const prague = d.firmDayConfig({ day_reset_time: "00:00", day_reset_tz: "Europe/Prague" });
  assert.equal(d.firmDayKeyOfTrade({ date: "2026-10-29", exit_time: "23:30" }, prague, { sourceZone: "Europe/Warsaw" }), "2026-10-29");
  const ny = d.firmDayConfig({ day_reset_time: "17:00", day_reset_tz: "America/New_York" });
  // 29.10 23:30 Warszawa = 18:30 NY → po resecie → dzień firmy 30.10
  assert.equal(d.firmDayKeyOfTrade({ date: "2026-10-29", exit_time: "23:30" }, ny, { sourceZone: "Europe/Warsaw" }), "2026-10-30");
  assert.equal(d.firmDayKeyOfTrade({ date: "2026-10-29", exit_time: "21:00" }, ny, { sourceZone: "Europe/Warsaw" }), "2026-10-29");
  // reset 06:00: noc należy do dnia poprzedniego
  const six = d.firmDayConfig({ day_reset_time: "06:00", day_reset_tz: "Europe/Warsaw" });
  assert.equal(d.firmDayKeyOfTrade({ date: "2026-10-29", exit_time: "03:00" }, six), "2026-10-28");
  // brak godziny → data dziennika; brak pola → null config
  assert.equal(d.firmDayKeyOfTrade({ date: "2026-10-29" }, ny), "2026-10-29");
  assert.equal(d.firmDayConfig({}), null);
  assert.equal(d.firmDayConfig({ day_reset_time: "17:00", day_reset_tz: "Nie/Istnieje" }).timeZone, "Europe/Warsaw");
});

test("strażnik z dniem firmy: transakcja po resecie liczy się do kolejnego dnia, dayNet z dziennika ignorowany", () => {
  const acc = { ...ddAccount, day_reset_time: "17:00", day_reset_tz: "America/New_York" };
  const list = [trade(1, "2026-10-29", -300, { exit_time: "23:30" }), trade(2, "2026-10-29", -100, { exit_time: "12:00" })];
  const g = p.accountGuard(acc, list, { dayKey: "2026-10-29", dayNet: -400, sourceZone: "Europe/Warsaw" });
  assert.equal(g.firmDay, true);
  assert.equal(g.daily.used, 100);
  assert.equal(g.total.equity, 9900);
  const next = p.accountGuard(acc, list, { dayKey: "2026-10-30", sourceZone: "Europe/Warsaw" });
  assert.equal(next.daily.used, 300);
  assert.equal(next.total.equity, 9600);
});

test("kalkulator: transakcja przekroczy limit albo zostanie N strat", () => {
  const g = p.guardStatus({ balance: 10000, dayNet: -200, totalNet: -850, maxDailyLossPercent: 5, maxAccountLossPercent: 10, oneR: 100 });
  // dzienny zapas 300, całkowity 150
  assert.deepEqual(p.tradeRiskCheck(g, 100), { breaches: [], breach: null, leftAfter: 50, lossesAfter: 0 });
  const over = p.tradeRiskCheck(g, 200);
  assert.deepEqual(over.breaches, ["total"]);
  assert.equal(over.breach, "total");
  assert.equal(p.tradeRiskCheck(g, 400).breach, "total");
  assert.deepEqual(p.tradeRiskCheck(p.guardStatus({ balance: 10000, maxDailyLossPercent: 5 }), 100), { breaches: [], breach: null, leftAfter: 400, lossesAfter: 4 });
  assert.equal(p.tradeRiskCheck(g, 0), null);
  assert.equal(p.tradeRiskCheck(p.guardStatus({ balance: 10000 }), 100), null);
});

test("strona Kont: nadpisania limitów tylko dla kont z nowymi polami", () => {
  const now = new Date(2026, 9, 29, 12);
  const s = p.computePropStatus(ddAccount, dayTrades, { today: now });
  assert.deepEqual(p.propLimitOverrides(ddAccount, dayTrades, s, { now }), { daily: null, total: null });
  const acc = { ...ddAccount, drawdown_type: "trailing", daily_loss_base: "day_start_balance" };
  const o = p.propLimitOverrides(acc, dayTrades, p.computePropStatus(acc, dayTrades, { today: now }), { now });
  assert.equal(o.total.floor, 9800);
  assert.equal(o.total.remaining, 500);
  assert.equal(o.daily.limit, 535);
  assert.equal(o.daily.todayLoss, 400);
  // worstDay zostaje z computePropStatus
  assert.equal(o.daily.worstDay.key, "2026-10-29");
});
