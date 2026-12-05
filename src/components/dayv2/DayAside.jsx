// Prawy panel: wynik za dyscyplinę, postęp (mapa ciepła, seria), odznaki, limity konta, "Twój plan".
import { Flame } from "lucide-react";
import { motion } from "framer-motion";
import { MOODS, effectiveTradeLimit, fmtMoney, isLimitLowered, moodLevel, riskPercent, dailyStopPercent, scoreHeadline } from "@/lib/dayFlow";
import { selectedSessionIds, sessionsSummary } from "@/lib/daySessions";
import { guardTone, lossWordKey } from "@/lib/propRules";
import { sessionPlanOf } from "@/lib/sessionPlans";
import { useLanguage } from "@/components/LanguageProvider";
import { Medal, ScoreRing } from "./parts";
import { CountUp, useEnterMotion } from "@/components/motion/dayMotion";

const DAY_LABELS = ["Pn", "", "Śr", "", "Pt"];

const GUARD_COLOR = { ok: "var(--mute)", warn: "#e3b341", stop: "#f2646a", noR: "var(--mute)" };

/** Komunikat strażnika: ile strat po 1R zostało do końca bliższego limitu. */
function guardMessage(guard, t) {
  const tone = guardTone(guard);
  if (tone === "none") return null;
  const n = String(guard.lossesLeft ?? "");
  const losses = t(lossWordKey(guard.lossesLeft));
  const which = guard.nearest === "total" ? t("guardLimitTotal") : t("guardLimitDaily");
  if (tone === "noR") return { tone, text: t("guardNoR") };
  if (tone === "stop") return { tone, text: t("guardStop") };
  if (tone === "warn") return { tone, text: t("guardWarn").replace("{n}", n).replace("{losses}", losses).replace("{limit}", which) };
  return { tone, text: t("guardOk").replace("{n}", n).replace("{losses}", losses) };
}

export default function DayAside({ doc, promise, discipline, heat, streak, avg30, badges, newBadgeKey, account, balance, stats, guard, sessions, pairs, activeSessionId }) {
  const { t } = useLanguage();
  const enter = useEnterMotion();
  const groups = [
    ["Przygotowanie", discipline.prep],
    ["Handel", discipline.trade],
    ["Refleksja", discipline.refl],
  ];
  const used = Math.max(0, -stats.net);
  const stop = dailyStopPercent(doc);
  const stopMoney = balance > 0 ? (balance * stop) / 100 : null;
  const propPct = parseFloat(account?.max_daily_loss_percent);
  const totalPct = parseFloat(account?.max_account_loss);
  const propName = account?.prop_firm || account?.broker || account?.name || "prop";
  const guardMsg = guard ? guardMessage(guard, t) : null;
  const risk = riskPercent(doc);
  const oneR = balance > 0 ? (balance * risk) / 100 : null;
  const mood = moodLevel(doc);
  const sessionNames = sessionsSummary(sessions, selectedSessionIds(doc)).names;
  // Plan sesji: trwającej / najbliższej (dziś) albo pierwszej — każda sesja ma własny bias i plan.
  const planIds = selectedSessionIds(doc);
  const planSid = planIds.includes(activeSessionId) ? activeSessionId : planIds[0] || null;
  const splan = sessionPlanOf(doc, planSid);
  const planSessionName = planIds.length > 1 ? sessions.find((x) => x.id === planSid)?.name || "" : "";
  const biasList = pairs.filter((p) => splan.bias_levels[p]?.bias);
  const promiseRule = doc?.promise?.acknowledged ? promise?.rule : null;

  return (
    <motion.aside className="dz-aside" aria-label="Podsumowanie dnia" variants={enter.group}>
      <motion.div className="card" variants={enter.item}>
        <div className="lab" style={{ marginBottom: 12 }}>
          Wynik dnia za dyscyplinę
        </div>
        <div className="dz-ring">
          <ScoreRing score={discipline.score} animated />
          <div className="t">
            <b>{scoreHeadline(discipline.score)}</b>
            {discipline.done} z {discipline.total} zasad spełnionych
          </div>
        </div>
        <div className="groups">
          {groups.map(([name, g], gi) => (
            <div className="grp" key={name}>
              <div className="row">
                <span>{name}</span>
                <span>
                  {g.done}/{g.total}
                </span>
              </div>
              <div className="bar">
                <i style={{ width: `${(g.done / g.total) * 100}%`, "--i": gi, ...(g.done === g.total ? { background: "var(--win)" } : null) }} />
              </div>
            </div>
          ))}
        </div>
      </motion.div>

      <motion.div className="card" variants={enter.item}>
        <div className="mbar">
          <span className="lab">Postęp</span>
          <span className="mono" style={{ fontSize: 12, color: "var(--mute)" }}>
            ostatnie 12 tygodni
          </span>
        </div>
        <div className="heat" role="img" aria-label="Mapa zamkniętych dni z ostatnich 12 tygodni">
          {DAY_LABELS.map((label, d) => (
            <HeatRow key={d} row={d} label={label} cells={heat.filter((c) => c.day === d)} />
          ))}
        </div>
        <div className="legend">
          mniej <i style={{ background: "color-mix(in srgb,var(--loss) 45%,transparent)" }} />
          <i style={{ background: "color-mix(in srgb,var(--warn) 45%,transparent)" }} />
          <i style={{ background: "color-mix(in srgb,var(--win) 40%,transparent)" }} />
          <i style={{ background: "color-mix(in srgb,var(--win) 80%,transparent)" }} /> więcej zasad
        </div>
        <div className="sstats">
          <div>
            <b>
              <Flame className="ico" style={{ color: "var(--warn)" }} />
              <CountUp value={streak} /> {streak === 1 ? "dzień" : "dni"}
            </b>
            <span>Seria zamkniętych dni</span>
          </div>
          <div>
            <b>{avg30 == null ? "—" : <CountUp value={avg30} format={(v) => `${Math.round(v)}%`} />}</b>
            <span>Średni wynik, 30 dni</span>
          </div>
        </div>
      </motion.div>

      <motion.div className="card" variants={enter.item}>
        <div className="mbar">
          <span className="lab">Odznaki</span>
          <span className="mono" style={{ fontSize: 12, color: "var(--mute)" }}>
            {badges.filter((b) => b.earned).length} / {badges.length}
          </span>
        </div>
        <div className="badges">
          {badges.map((b, i) => (
            <div key={b.key} className={`bdg${b.earned ? "" : " lock"}${newBadgeKey === b.key ? " new" : ""}`} title={`${b.name}: ${Math.min(b.count, b.goal)}/${b.goal} ${b.desc}`}>
              <Medal earned={b.earned} index={i} />
              <b>{b.name}</b>
              {b.earned ? (
                <small>zdobyta</small>
              ) : (
                <>
                  <div className="pb">
                    <i style={{ width: `${(Math.min(b.count, b.goal) / b.goal) * 100}%` }} />
                  </div>
                  <small>
                    {Math.min(b.count, b.goal)}/{b.goal}
                  </small>
                </>
              )}
            </div>
          ))}
        </div>
      </motion.div>

      <motion.div className="card" variants={enter.item}>
        <div className="lab" style={{ marginBottom: 12 }}>
          Limity konta
        </div>
        <div className="lim">
          <div>
            <div className="row">
              <span>Twój stop dzienny (−{stop}%)</span>
              <b>{stopMoney == null ? "—" : `${fmtMoney(Math.max(0, stopMoney - used), { sign: false })} wolne`}</b>
            </div>
            <div className="bar">
              <i style={{ width: `${stopMoney ? Math.min(100, (used / stopMoney) * 100) : 0}%`, background: "var(--warn)", "--i": 0 }} />
            </div>
          </div>
          {guard?.daily ? (
            <div>
              <div className="row">
                <span>
                  Daily loss {propName} ({propPct}%)
                </span>
                <b>{fmtMoney(guard.daily.left, { sign: false })}</b>
              </div>
              <div className="bar">
                <i style={{ width: `${Math.min(100, guard.daily.ratio * 100)}%`, background: "var(--loss)", "--i": 1 }} />
              </div>
            </div>
          ) : (
            <div className="row">
              <span>Daily loss prop firmy</span>
              <b className="mut">ustaw w Kontach</b>
            </div>
          )}
          {guard?.total ? (
            <div>
              <div className="row">
                <span>
                  {t("guardTotalRow")} ({totalPct}%)
                </span>
                <b>{fmtMoney(guard.total.left, { sign: false })}</b>
              </div>
              <div className="bar">
                <i style={{ width: `${Math.min(100, guard.total.ratio * 100)}%`, background: "var(--loss)", "--i": 2 }} />
              </div>
            </div>
          ) : null}
          {guardMsg ? (
            <p className={`gmsg ${guardMsg.tone}`} role="status" style={{ color: GUARD_COLOR[guardMsg.tone] }}>
              {guardMsg.text}
            </p>
          ) : null}
          <div className="row">
            <span>1R przy {risk.toFixed(2)}%</span>
            <b>{oneR == null ? "—" : fmtMoney(oneR, { sign: false })}</b>
          </div>
        </div>
      </motion.div>

      <motion.div className="card" variants={enter.item}>
        <div className="lab" style={{ marginBottom: 10 }}>
          Twój plan
        </div>
        <div className="planbox">
          <div>
            Nastrój: <b>{mood != null ? MOODS[mood].label : "—"}</b>
          </div>
          <div>
            Sesje: <b>{sessionNames || "—"}</b>
          </div>
          <div>
            Bias{planSessionName ? ` (${planSessionName})` : ""}:{" "}
            <b>
              {biasList.length
                ? biasList.map((p, i) => {
                    const b = splan.bias_levels[p].bias;
                    return (
                      <span key={p}>
                        {i ? ", " : ""}
                        {p} <span className={b === "long" ? "pos" : b === "short" ? "neg" : ""}>{b === "long" ? "Long" : b === "short" ? "Short" : "Neutral"}</span>
                      </span>
                    );
                  })
                : "—"}
            </b>
          </div>
          <div>
            Limit:{" "}
            <b>
              {effectiveTradeLimit(doc)} trans. · {risk.toFixed(2)}% · stop −{stop}%
            </b>
            {isLimitLowered(doc) ? (
              <>
                {" "}
                <span className="tag soon">obniżony</span>
              </>
            ) : null}
          </div>
          {splan.plan_sentence.trim() ? <div style={{ color: "var(--fg)", borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 2 }}>{splan.plan_sentence}</div> : null}
          {promiseRule ? (
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 2 }}>
              <span className="wrn">Obietnica: </span>
              <b>{promiseRule}</b>
            </div>
          ) : null}
        </div>
      </motion.div>
    </motion.aside>
  );
}

function HeatRow({ label, cells, row }) {
  return (
    <>
      <span>{label}</span>
      {cells.map((c, col) => (
        <i
          key={c.dateIso}
          style={{ "--i": col * 5 + row }}
          className={[c.kind === "fut" ? "fut" : "", c.kind === "now" ? "now" : "", c.level ? `l${c.level}` : ""].filter(Boolean).join(" ")}
          title={`${c.dateIso}${c.level ? "" : c.kind === "past" ? " · niezamknięty" : ""}`}
        />
      ))}
    </>
  );
}
