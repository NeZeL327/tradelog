// Pasek "Dziś": data, status rynku na żywo, trzy liczby, następny krok i oś dnia 00–24.
import { Check, ChevronRight, Smartphone } from "lucide-react";
import { motion } from "framer-motion";
import { fmtMoney, fmtR, marketStatus } from "@/lib/dayFlow";
import { hhmmOf, sessionOfMinute } from "@/lib/daySessions";
import { toneColor } from "./parts";
import { CountUp, useEnterMotion } from "@/components/motion/dayMotion";

const pct = (minutes) => `${((Math.max(0, Math.min(1440, minutes)) / 1440) * 100).toFixed(2)}%`;
const onAxis = (minutes) => `calc(66px + (100% - 66px) * ${Math.max(0, Math.min(1440, minutes)) / 1440})`;

export default function DayHero({ dateLabel, isToday, nowMin, sessions, selectedIds, views, stats, limit, discipline, news, next, onNext, onWork }) {
  const enter = useEnterMotion();
  const status = marketStatus({ minutes: nowMin, sessions, news, isToday });
  // Kropka trafia na tor sesji, w której było wejście (najpierw wybrane sesje, potem dowolna).
  const laneOf = (m) =>
    (selectedIds.length && sessionOfMinute(sessions, m, selectedIds))?.id ||
    sessionOfMinute(sessions, m)?.id ||
    selectedIds[0] ||
    "london";
  const dots = views.filter((v) => v.minutes != null).map((v, i) => ({ ...v, lane: laneOf(v.minutes), order: i }));
  return (
    <motion.section className="hero" aria-label="Dziś" variants={enter.itemGroup}>
      <div className="htop">
        <motion.div variants={enter.item}>
          <div className="hdate">{dateLabel}</div>
          <div className={`hstat${status.tone === "warn" ? " warn" : ""}`}>
            <span className={`ldot${status.tone === "warn" ? " warn" : status.tone === "live" ? "" : " off"}`} />
            <span>{status.parts.map((p, i) => (p.strong ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>))}</span>
          </div>
        </motion.div>
        <div className="hnums">
          <motion.div variants={enter.item}>
            <span className="l">Wynik dziś</span>
            <b className={stats.net >= 0 ? "pos" : "neg"}>{stats.closed ? <CountUp value={stats.net} format={fmtMoney} /> : "$0"}</b>
            <small>{stats.rCount ? fmtR(stats.r) : "—"}</small>
          </motion.div>
          <motion.div variants={enter.item}>
            <span className="l">Transakcje</span>
            <b>
              <CountUp value={stats.n} />
              <em> / {limit}</em>
            </b>
            <small>{stats.n >= limit ? "limit osiągnięty" : `zostało ${limit - stats.n}`}</small>
          </motion.div>
          <motion.div variants={enter.item}>
            <span className="l">Dyscyplina</span>
            <b style={{ color: toneColor(discipline.score) }}>
              <CountUp value={discipline.score} />%
            </b>
            <small>
              {discipline.done} z {discipline.total} zasad
            </small>
          </motion.div>
        </div>
        <motion.div className="hcta" variants={enter.item}>
          <span>Następny krok</span>
          <button type="button" className={`btn${next.disabled ? "" : " pri"}`} disabled={next.disabled} onClick={() => onNext(next.action)}>
            {next.disabled ? <Check className="ico" style={{ color: "var(--win)" }} /> : null}
            {next.label}
            {next.disabled ? null : <ChevronRight className="ico" />}
          </button>
          <button type="button" className="btn sm" onClick={onWork}>
            <Smartphone className="ico" />
            Tryb w pracy / skupienia
          </button>
        </motion.div>
      </div>

      <motion.div className="tl" variants={enter.item}>
        {isToday ? (
          <div className="now" style={{ left: onAxis(nowMin) }}>
            <b>{hhmmOf(nowMin)}</b>
          </div>
        ) : null}
        {news
          .filter((n) => n.impact === "high")
          .map((n, i) => (
            <span key={`nl${i}`} className="nline" style={{ left: onAxis(n.minutes) }} />
          ))}
        {sessions.map((s) => (
          <div key={s.id} className={`lane${selectedIds.includes(s.id) ? " on" : ""}`} style={{ "--sc": s.color }}>
            <em>{s.name}</em>
            <span className="bar" style={{ left: pct(s.from), width: pct(s.to - s.from) }} title={`${s.name} ${s.label}`} />
            {s.killZone ? (
              <span
                className="kz"
                style={{ left: pct(s.killZone.from), width: pct(s.killZone.to - s.killZone.from) }}
                title={`${s.killZone.label} ${hhmmOf(s.killZone.from)}–${hhmmOf(s.killZone.to)}`}
              />
            ) : null}
            {dots
              .filter((v) => v.lane === s.id)
              .map((v) => (
                  <span
                    key={v.id}
                    className={`tdot ${(v.net ?? 0) >= 0 ? "w" : "l"}`}
                    style={{ left: pct(v.minutes), "--i": v.order }}
                    title={`${v.time} ${v.symbol} ${v.dir === "L" ? "Long" : "Short"} ${fmtR(v.r)} (${fmtMoney(v.net)})`}
                  />
                ))}
          </div>
        ))}
        <div className="lane news">
          <em>Newsy</em>
          {news.map((n, i) => (
            <span
              key={`n${i}`}
              className={`nw ${n.impact}`}
              style={{ left: pct(n.minutes) }}
              title={`${n.time} ${n.cur} ${n.name}${n.impact === "high" ? " · wysoki wpływ" : ""}`}
            />
          ))}
        </div>
        <div className="ticks">
          {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
            <span key={h} style={{ left: pct(h * 60) }}>
              {String(h).padStart(2, "0")}
            </span>
          ))}
        </div>
      </motion.div>
      <div className="tlleg">
        <span>
          <i style={{ background: "color-mix(in srgb,var(--accent) 42%,transparent)", border: "1px solid var(--accent2)" }} />
          Twoje sesje
        </span>
        <span>
          <i style={{ background: "repeating-linear-gradient(135deg,color-mix(in srgb,var(--warn) 75%,transparent) 0 3px,color-mix(in srgb,var(--warn) 35%,transparent) 3px 6px)" }} />
          Kill zone
        </span>
        <span>
          <i style={{ background: "var(--win)", width: 9, height: 9, borderRadius: "50%" }} />
          Zysk
        </span>
        <span>
          <i style={{ background: "var(--loss)", width: 9, height: 9, borderRadius: "50%" }} />
          Strata
        </span>
        <span>
          <i style={{ background: "var(--loss)", width: 9, height: 9, transform: "rotate(45deg)" }} />
          News wysoki
        </span>
        <span>
          <i style={{ background: "var(--orange)", width: 9, height: 9, transform: "rotate(45deg)" }} />
          średni
        </span>
        <span>Godziny polskie</span>
      </div>
    </motion.section>
  );
}
