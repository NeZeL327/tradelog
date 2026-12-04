// Panel konta prop: szacunek z zapisanych, zamkniętych transakcji. Tylko odczyt — nic nie zapisuje.
// Limity z pól konta: max_daily_loss_percent i max_account_loss (% kapitału początkowego),
// profit_target (kwota). Drawdown liczony statycznie od initial_balance (jak dotąd w aplikacji).
import { dayKeyOf, tradeDayKey } from "@/lib/calendarAggregates";
import { getTradeRealizedPL, isClosedTrade } from "@/lib/utils";
import { firmDayConfig, firmDayKeyOfInstant, firmDayKeyOfTrade } from "@/lib/propDay";

const num = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
};
const positive = (value) => {
  const n = num(value);
  return n != null && n > 0 ? n : null;
};
const round2 = (n) => Math.round(n * 100) / 100;

/** Poziom zużycia limitu: < 70% ok, 70–90% ostrzeżenie, > 90% krytyczny. null = brak danych. */
export function limitTone(used) {
  if (used == null || !Number.isFinite(used)) return null;
  if (used > 0.9) return "danger";
  if (used > 0.7) return "warn";
  return "ok";
}

/** Data z pola Firestore (Timestamp, {seconds}, ISO, ms) albo null. */
export function toDateValue(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Wynik zamkniętych transakcji konta wg dnia (YYYY-MM-DD → P&L), dni rosnąco. */
export function dailyResults(trades) {
  const map = new Map();
  for (const trade of trades || []) {
    const key = tradeDayKey(trade?.date);
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + (getTradeRealizedPL(trade) ?? 0));
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, pl]) => ({ key, pl: round2(pl) }));
}

/**
 * Stan konta prop. account: dokument konta; trades: wszystkie transakcje (filtrowane tu po account.id).
 * Zwraca null w polach, których nie da się policzyć (brak limitu, brak kapitału, brak transakcji).
 */
export function computePropStatus(account, trades, { today = new Date() } = {}) {
  const accountId = String(account?.id ?? "");
  const own = (trades || []).filter((trade) => String(trade?.account_id) === accountId && isClosedTrade(trade));
  const initial = positive(account?.initial_balance);
  const days = dailyResults(own);
  const netPL = round2(days.reduce((sum, day) => sum + day.pl, 0));
  const equity = initial != null ? round2(initial + netPL) : null;

  // Krzywa kapitału po dniach (od kapitału początkowego).
  let running = initial ?? 0;
  const curve = initial != null
    ? [{ key: "start", equity: initial }, ...days.map((day) => ({ key: day.key, equity: round2((running += day.pl)) }))]
    : [];

  const dailyPct = positive(account?.max_daily_loss_percent);
  let daily = null;
  if (initial != null && dailyPct != null) {
    const limit = round2((initial * dailyPct) / 100);
    const todayKey = dayKeyOf(today);
    const todayPl = days.find((day) => day.key === todayKey)?.pl ?? 0;
    const worst = days.reduce((min, day) => (min == null || day.pl < min.pl ? day : min), null);
    const worstLoss = worst && worst.pl < 0 ? -worst.pl : 0;
    daily = {
      limit,
      todayLoss: round2(Math.max(0, -todayPl)),
      todayUsed: Math.max(0, -todayPl) / limit,
      worstDay: worst && worst.pl < 0 ? worst : null,
      worstUsed: worstLoss / limit,
    };
  }

  const totalPct = positive(account?.max_account_loss);
  let total = null;
  if (initial != null && totalPct != null) {
    const limit = round2((initial * totalPct) / 100);
    const floor = round2(initial - limit);
    const lost = Math.max(0, initial - equity);
    const remaining = round2(equity - floor);
    total = {
      limit,
      floor,
      remaining,
      // Pozostały bufor jako % kapitału początkowego (względem limitu wychodziłoby > 100% przy zysku).
      remainingPct: round2((remaining / initial) * 100),
      used: lost / limit,
    };
  }

  const targetAmount = positive(account?.profit_target);
  const target = targetAmount != null
    ? {
      target: targetAmount,
      progress: Math.max(0, netPL) / targetAmount,
      remaining: round2(Math.max(0, targetAmount - netPL)),
    }
    : null;

  const best = days.reduce((max, day) => (max == null || day.pl > max.pl ? day : max), null);
  const consistency = {
    bestDay: best && best.pl > 0 ? best : null,
    // Udział najlepszego dnia w całym zysku; tylko gdy konto jest na plusie.
    share: best && best.pl > 0 && netPL > 0 ? best.pl / netPL : null,
  };

  const changes = [account?.updatedAt, account?.createdAt, ...own.flatMap((trade) => [trade?.updatedAt, trade?.createdAt])]
    .map(toDateValue)
    .filter(Boolean);
  const lastChange = changes.length ? new Date(Math.max(...changes.map((date) => date.getTime()))) : null;

  return {
    initial,
    netPL,
    equity,
    tradingDays: days.length,
    daily,
    total,
    target,
    consistency,
    curve,
    lastChange,
    hasLimits: Boolean(daily || total || target),
  };
}

/**
 * Czy planowane ryzyko transakcji zmieści się w pozostałym dziennym limicie konta (szacunek, tylko odczyt).
 * status: wynik computePropStatus; riskAmount: kwota ryzyka transakcji. null = brak danych do oceny.
 */
export function dailyLimitFit(status, riskAmount) {
  const risk = Number(riskAmount);
  if (!status?.daily || !(risk > 0)) return null;
  const left = Math.max(0, status.daily.limit - status.daily.todayLoss);
  return {
    riskPctOfAccount: status.initial ? round2((risk / status.initial) * 100) : null,
    left: round2(left),
    fits: risk <= left + 1e-9,
    usedAfter: (status.daily.todayLoss + risk) / status.daily.limit,
  };
}

// ─── Strażnik konta prop ──────────────────────────────────────────────────────
// Czyste funkcje, tylko odczyt. Nie zmieniają obliczeń P&L/R/statystyk — biorą gotowe wyniki.

/**
 * Zapas do limitu dziennego i całkowitego oraz liczba strat po 1R do końca limitu.
 * balance: kapitał bazowy konta; dayNet: wynik dnia; totalNet: wynik całkowity konta;
 * maxDailyLossPercent / maxAccountLossPercent: limity w % (brak / ≤ 0 = limit nieustawiony);
 * oneR: kwota 1R (brak / ≤ 0 = nie liczymy strat do końca).
 * Opcjonalnie (brak = dotychczasowe zachowanie):
 *  drawdownType: static (od balance) | trailing | eod_trailing — dla trailing próg = szczyt − limit,
 *    ale nie wyżej niż balance (zatrzymuje się na saldzie początkowym); peakBalance: szczyt salda;
 *  dailyBase: kwota, od której liczony jest limit dzienny (saldo na początek dnia firmy).
 * Wartości null oznaczają „nie da się policzyć”.
 */
export function guardStatus({
  balance,
  dayNet = 0,
  totalNet = 0,
  maxDailyLossPercent,
  maxAccountLossPercent,
  oneR,
  drawdownType = "static",
  peakBalance,
  dailyBase,
} = {}) {
  const base = positive(balance);
  const dayPl = num(dayNet) ?? 0;
  const totalPl = num(totalNet) ?? 0;
  const dailyPct = positive(maxDailyLossPercent);
  const totalPct = positive(maxAccountLossPercent);

  let daily = null;
  if (base != null && dailyPct != null) {
    const limit = ((positive(dailyBase) ?? base) * dailyPct) / 100;
    const used = Math.max(0, -dayPl);
    daily = {
      limit: round2(limit),
      used: round2(used),
      left: round2(Math.max(0, limit - used)),
      ratio: used / limit,
      breached: used >= limit - 1e-9,
    };
  }

  let total = null;
  if (base != null && totalPct != null) {
    const limit = (base * totalPct) / 100;
    const trailing = drawdownType === "trailing" || drawdownType === "eod_trailing";
    const peak = trailing ? Math.max(base, num(peakBalance) ?? base) : base;
    const floor = Math.min(base, peak - limit);
    const equity = base + totalPl;
    // static: used = base − equity (jak computePropStatus); trailing: odległość od progu względem limitu.
    const used = Math.max(0, limit - (equity - floor));
    total = {
      type: trailing ? drawdownType : "static",
      limit: round2(limit),
      floor: round2(floor),
      peak: round2(peak),
      equity: round2(equity),
      used: round2(used),
      left: round2(Math.max(0, equity - floor)),
      ratio: used / limit,
      breached: equity <= floor + 1e-9,
    };
  }

  let left = null;
  let nearest = null;
  if (daily && total) {
    nearest = total.left < daily.left ? "total" : "daily";
    left = Math.min(daily.left, total.left);
  } else if (daily) {
    nearest = "daily";
    left = daily.left;
  } else if (total) {
    nearest = "total";
    left = total.left;
  }

  const r = positive(oneR);
  const lossesLeft = left != null && r != null ? Math.floor((left + 1e-9) / r) : null;

  return {
    daily,
    total,
    left,
    nearest,
    oneR: r,
    lossesLeft,
    hasLimits: Boolean(daily || total),
  };
}

/** Ton komunikatu strażnika: none (brak limitów) | noR | ok (≥ 3 straty) | warn (1–2) | stop (0). */
export function guardTone(guard) {
  if (!guard?.hasLimits) return "none";
  if (guard.lossesLeft == null) return "noR";
  if (guard.lossesLeft <= 0) return "stop";
  if (guard.lossesLeft <= 2) return "warn";
  return "ok";
}

/** Kapitał bazowy konta — ta sama zasada co accountBaseBalance (początkowy, potem aktualny). */
export function guardBalance(account) {
  const initial = Number(account?.initial_balance);
  if (Number.isFinite(initial) && initial > 0) return initial;
  const current = Number(account?.current_balance);
  if (Number.isFinite(current) && current > 0) return current;
  return 0;
}

/**
 * Strażnik z dokumentu konta i transakcji, na dzień dayKey (YYYY-MM-DD).
 * Bez nowych pól konta: dzień jak w dzienniku (tradeDayKey), dayNet ze strony Dzień (statsOf), drawdown
 * statyczny, limit dzienny od kapitału — identycznie jak dotychczasowa karta „Limity konta”.
 * Z polami: day_reset_time/day_reset_tz (dzień firmy), drawdown_type, daily_loss_base.
 * Wynik całkowity: zamknięte transakcje konta do końca dnia dayKey (dla dziś = computePropStatus).
 * sourceZone: strefa, w której zapisane są godziny transakcji (ustawienia użytkownika).
 */
export function accountGuard(account, trades, { dayKey, dayNet, oneR, now = new Date(), sourceZone } = {}) {
  const accountId = String(account?.id ?? "");
  const firm = firmDayConfig(account);
  const keyOf = firm
    ? (trade) => firmDayKeyOfTrade(trade, firm, { sourceZone })
    : (trade) => tradeDayKey(trade?.date);
  const key = dayKey || (firm ? firmDayKeyOfInstant(now, firm) : dayKeyOf(now));
  const closeOrder = (trade) => `${String(trade?.close_date || trade?.date || "").slice(0, 10)} ${trade?.exit_time || ""}`;
  const own = (trades || [])
    .filter((trade) => String(trade?.account_id) === accountId && isClosedTrade(trade))
    .map((trade) => ({ key: keyOf(trade), order: closeOrder(trade), pl: getTradeRealizedPL(trade) ?? 0 }))
    .filter((row) => row.key && row.key <= key)
    .sort((a, b) => a.key.localeCompare(b.key) || a.order.localeCompare(b.order));

  const balance = guardBalance(account);
  let dayPl = 0;
  let priorPl = 0;
  let running = balance;
  let tradePeak = balance;
  const dayEnd = new Map();
  for (const row of own) {
    running += row.pl;
    tradePeak = Math.max(tradePeak, running);
    if (row.key === key) dayPl += row.pl;
    else {
      priorPl += row.pl;
      dayEnd.set(row.key, running);
    }
  }
  const type = account?.drawdown_type === "trailing" || account?.drawdown_type === "eod_trailing" ? account.drawdown_type : "static";
  const peak = type === "trailing" ? tradePeak : type === "eod_trailing" ? Math.max(balance, ...dayEnd.values()) : balance;
  const useJournalDay = !firm && num(dayNet) != null;

  return {
    ...guardStatus({
      balance,
      dayNet: useJournalDay ? num(dayNet) : round2(dayPl),
      totalNet: round2(priorPl + dayPl),
      maxDailyLossPercent: account?.max_daily_loss_percent,
      maxAccountLossPercent: account?.max_account_loss,
      oneR,
      drawdownType: type,
      peakBalance: round2(peak),
      dailyBase: account?.daily_loss_base === "day_start_balance" ? round2(balance + priorPl) : undefined,
    }),
    dayKey: key,
    firmDay: Boolean(firm),
  };
}

/**
 * Ocena jednej planowanej transakcji (kalkulator / formularz): czy strata `risk` przekroczy limit
 * i ile strat po 1R (= risk) zostanie potem. guard: wynik accountGuard/guardStatus.
 */
export function tradeRiskCheck(guard, risk) {
  const r = positive(risk);
  if (!guard?.hasLimits || r == null) return null;
  const breaches = [];
  if (guard.daily && r > guard.daily.left + 1e-9) breaches.push("daily");
  if (guard.total && r > guard.total.left + 1e-9) breaches.push("total");
  const leftAfter = Math.max(0, (guard.left ?? 0) - r);
  return {
    breaches,
    breach: breaches.length === 1 ? breaches[0] : breaches.length ? guard.nearest : null,
    leftAfter: round2(leftAfter),
    lossesAfter: breaches.length ? 0 : Math.floor((leftAfter + 1e-9) / r),
  };
}

/** Klucz tłumaczenia słowa „strata” dla liczby n (PL: 1 strata, 2–4 straty, 5+ strat). */
export function lossWordKey(n) {
  const v = Math.abs(Math.trunc(Number(n) || 0));
  if (v === 1) return "guardLossOne";
  const last = v % 10;
  const lastTwo = v % 100;
  return last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? "guardLossFew" : "guardLossMany";
}

// ─── Prawdziwy P&L (koszty challenge'ów, resetów, opłaty i wypłaty) ───────────

/**
 * P&L konta po kosztach. accountNet: wynik transakcji (bez zmian); costs: prop_costs konta;
 * currency: waluta konta — wpisy w innej walucie są pomijane (skipped), żeby nie mieszać walut.
 * trueNet = pnl − (challenge + reset + fee) + payout.
 */
export function trueNetPL({ accountNet = 0, costs = [], currency = "" } = {}) {
  const pnl = num(accountNet) ?? 0;
  const cur = String(currency || "").trim().toUpperCase();
  let costSum = 0;
  let payouts = 0;
  let skipped = 0;
  for (const cost of Array.isArray(costs) ? costs : []) {
    const amount = Math.abs(num(cost?.amount) ?? 0);
    if (!(amount > 0)) continue;
    const costCur = String(cost?.currency || "").trim().toUpperCase();
    if (cur && costCur && costCur !== cur) {
      skipped += 1;
      continue;
    }
    // challenge / reset / fee (i nieznany typ) to koszt; payout to wypłata na plus.
    if (cost?.type === "payout") payouts += amount;
    else costSum += amount;
  }
  return {
    pnl: round2(pnl),
    costs: round2(costSum),
    payouts: round2(payouts),
    trueNet: round2(pnl - costSum + payouts),
    skipped,
  };
}

/** Prawdziwy P&L jednego konta z dokumentu i transakcji (P&L jak w computePropStatus). */
export function accountTrueNet(account, trades) {
  return trueNetPL({
    accountNet: computePropStatus(account, trades).netPL,
    costs: account?.prop_costs,
    currency: account?.currency,
  });
}

/**
 * Suma prawdziwego P&L kont grupy challenge'u (challenge_group_id === gid albo konto o id === gid).
 * mixed = konta grupy mają różne waluty (wtedy suma nie ma sensu — pokaż „—”).
 */
export function groupTrueNet(accounts, trades, gid) {
  const key = String(gid || "");
  const members = key
    ? (accounts || []).filter((acc) => String(acc?.challenge_group_id || "") === key || String(acc?.id) === key)
    : [];
  return sumTrueNet(members, trades);
}

/** Suma prawdziwego P&L listy kont. */
export function sumTrueNet(accountList, trades) {
  const list = accountList || [];
  const currencies = new Set(list.map((acc) => String(acc?.currency || "").toUpperCase()).filter(Boolean));
  const out = { pnl: 0, costs: 0, payouts: 0, trueNet: 0, skipped: 0, count: list.length, mixed: currencies.size > 1, currency: [...currencies][0] || "" };
  for (const acc of list) {
    const one = accountTrueNet(acc, trades);
    out.pnl += one.pnl;
    out.costs += one.costs;
    out.payouts += one.payouts;
    out.trueNet += one.trueNet;
    out.skipped += one.skipped;
  }
  out.pnl = round2(out.pnl);
  out.costs = round2(out.costs);
  out.payouts = round2(out.payouts);
  out.trueNet = round2(out.trueNet);
  return out;
}

/**
 * Limity do wyświetlenia na stronie Kont dla kont z nowymi polami prop. Zwraca nadpisania tylko tam,
 * gdzie konto ma ustawienia inne niż domyślne (dzień firmy / saldo na start dnia → limit dzienny;
 * trailing / EOD → limit łączny). null = pokaż wynik computePropStatus bez zmian.
 */
export function propLimitOverrides(account, trades, status, { sourceZone, now = new Date() } = {}) {
  const customDaily = Boolean(firmDayConfig(account)) || account?.daily_loss_base === "day_start_balance";
  const customTotal = account?.drawdown_type === "trailing" || account?.drawdown_type === "eod_trailing";
  if (!(customDaily && status?.daily) && !(customTotal && status?.total)) return { daily: null, total: null };
  const guard = accountGuard(account, trades, { sourceZone, now });
  const daily = customDaily && status?.daily && guard.daily
    ? { ...status.daily, limit: guard.daily.limit, todayLoss: guard.daily.used, todayUsed: guard.daily.ratio }
    : null;
  const total = customTotal && status?.total && guard.total
    ? {
      ...status.total,
      remaining: guard.total.left,
      remainingPct: status.initial ? round2((guard.total.left / status.initial) * 100) : 0,
      used: guard.total.ratio,
      floor: guard.total.floor,
    }
    : null;
  return { daily, total };
}
