// Podgląd zapisanego dnia (tylko odczyt) — czyste składanie danych z planu dnia i transakcji.
// Nic nie zapisuje. Wynik $/R i statystyki z istniejącego statsOf (bez zmian w obliczeniach).
import { DAY_TAGS, MOODS, prepRulesOf, statsOf } from "@/lib/dayFlow";
import { SESSION_WINDOWS, selectedSessionIds } from "@/lib/daySessions";
import { ENTRY_STATUS_LABEL, hhmmOfIso, sortByTime } from "@/lib/dayNotes";
import { sessionPlanOf } from "@/lib/sessionPlans";

const text = (value) => String(value ?? "").trim();
const num = (value) => {
  if (value === "" || value == null) return null;
  const n = parseFloat(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const BIAS_LABEL = { long: "Long", short: "Short", neutral: "Neutralnie" };
const timeKey = (hhmm) => (/^\d{2}:\d{2}$/.test(hhmm || "") ? hhmm : "99:99");

/** Model podglądu dnia: plan (dokument day_plans) + widoki transakcji dnia (tradeView). */
export function dayPreviewModel(plan, views = [], { dateIso } = {}) {
  const p = plan || {};
  const date = text(p.date) || text(dateIso);
  const list = Array.isArray(views) ? views : [];
  const stats = statsOf(list);

  const moodLevel = Number.isInteger(p.mood_v2?.level) ? p.mood_v2.level : null;
  const moodDef = moodLevel != null ? MOODS[moodLevel] : null;
  const mood = moodDef ? { label: moodDef.label, color: moodDef.color, note: text(p.mood_v2?.note) } : null;
  const score = num(p.discipline_day?.score);

  const sessions = selectedSessionIds(p)
    .map((id) => SESSION_WINDOWS.find((s) => s.id === id))
    .filter(Boolean)
    .map((s) => ({ id: s.id, name: s.name, color: s.color }));

  const biasOf = (map) =>
    Object.entries(map && typeof map === "object" ? map : {})
      .map(([pair, v]) => ({
        pair,
        bias: BIAS_LABEL[v?.bias] ? v.bias : null,
        biasLabel: BIAS_LABEL[v?.bias] || "",
        levels: text(v?.levels),
      }))
      .filter((b) => b.bias || b.levels);
  const bias = biasOf(p.bias_levels);
  // Plan każdej wybranej sesji osobno (session_plans; pierwsza sesja starego dnia = stare pola).
  const sessionPlans = sessions.map((s) => {
    const sp = sessionPlanOf(p, s.id);
    return {
      ...s,
      bias: biasOf(sp.bias_levels),
      sentence: text(sp.plan_sentence),
      prepDone: prepRulesOf(p).filter((r) => sp.prep[r.key]).length,
      prepTotal: prepRulesOf(p).length,
    };
  });

  const limits = {
    tradeLimit: num(p.parameters?.trade_limit),
    riskPercent: num(p.parameters?.max_risk_percent),
    dailyStopPercent: num(p.limits?.daily_stop_percent),
  };

  const news = (Array.isArray(p.news_manual) ? p.news_manual : [])
    .filter((n) => text(n?.name) || text(n?.cur))
    .map((n) => ({ time: text(n.time), cur: text(n.cur).toUpperCase(), name: text(n.name), impact: n.impact === "high" ? "high" : "med" }))
    .sort((a, b) => timeKey(a.time).localeCompare(timeKey(b.time)));

  const notes = sortByTime(p.session_notes)
    .filter((n) => text(n?.text))
    .map((n, i) => ({
      id: n.id || `n${i}`,
      time: hhmmOfIso(n.created_at, date),
      text: text(n.text),
      tags: Array.isArray(n.tags) ? n.tags.filter(Boolean) : [],
      edited: !!n.edited_at,
    }));

  const entries = (Array.isArray(p.live_entries) ? p.live_entries : [])
    .filter((e) => text(e?.symbol))
    .map((e, i) => {
      const status = ENTRY_STATUS_LABEL[e.status] ? e.status : "open";
      return {
        id: e.id || `e${i}`,
        time: text(e.time) || hhmmOfIso(e.created_at, date),
        symbol: text(e.symbol).toUpperCase(),
        dir: e.direction === "short" ? "S" : "L",
        status,
        statusLabel: ENTRY_STATUS_LABEL[status],
        resultR: status === "open" || status === "cancelled" ? null : num(e.result_r) ?? (status === "be" ? 0 : null),
        riskPercent: num(e.risk_percent),
        strategyId: text(e.strategy_id),
        sl: text(e.sl),
        tp: text(e.tp),
        note: text(e.note),
      };
    })
    .sort((a, b) => timeKey(a.time).localeCompare(timeKey(b.time)));

  const adherence = num(p.plan_adherence);
  const summary = {
    wentWell: text(p.post_session?.went_well),
    improveNext: text(p.post_session?.improve_next),
    adherence: adherence != null && adherence >= 1 && adherence <= 5 ? Math.round(adherence) : null,
    tags: (Array.isArray(p.day_tags) ? p.day_tags : []).filter(Boolean).map((label) => ({ label, good: !!DAY_TAGS.find((t) => t.label === label)?.good })),
    tomorrowRule: text(p.promise?.tomorrow_rule),
  };

  const planSentence = text(p.plan_sentence);
  const hasLimits = limits.tradeLimit != null || limits.riskPercent != null || limits.dailyStopPercent != null;
  return {
    date,
    closed: p.status === "closed",
    closedAt: text(p.closed_at) || null,
    stats,
    score,
    mood,
    plan: { sessions, sentence: planSentence, bias, limits, news, sessionPlans },
    notes,
    entries,
    views: list,
    summary,
    has: {
      plan: !!(sessions.length || planSentence || bias.length || hasLimits || news.length),
      sessionPlans: sessionPlans.length > 1,
      limits: hasLimits,
      notes: notes.length > 0,
      entries: entries.length > 0,
      trades: list.length > 0,
      summary: !!(summary.wentWell || summary.improveNext || summary.adherence || summary.tags.length || summary.tomorrowRule),
    },
  };
}
