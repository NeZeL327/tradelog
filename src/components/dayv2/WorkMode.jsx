// Tryb w pracy / skupienia: pełny ekran (telefon i komputer) — status sesji z odliczaniem, ostrzeżenie o newsie,
// plan bieżącej sesji (bias, poziomy, zasady), wynik i limity, notatki i wejścia. Esc zamyka. Tylko istniejące zapisy
// (notatki, wejścia) — liczby z tych samych funkcji co strona Dzień.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, Clock, Coffee, Crosshair, MonitorSmartphone, Pin, X } from "lucide-react";
import { QUICK_NOTES, fmtMoney, fmtR, newsWarning, nextNews, prepRulesOf } from "@/lib/dayFlow";
import { hhmmOf, selectedSessionIds, warsawMinutesOf } from "@/lib/daySessions";
import { sessionPlanOf } from "@/lib/sessionPlans";
import { entryGate, focusStatus, lossBreak, stopRoom } from "@/lib/focusMode";
import { NoteComposer, NotesList } from "./NotesPanel";
import { LiveEntries } from "./LiveEntries";
import { toneColor } from "./parts";

const GATE = {
  go: { title: "Szukaj wejścia", sub: "Wszystkie warunki spełnione — działaj według planu." },
  wait: { title: "Ostrożnie", sub: "" },
  stop: { title: "Nie wchodź teraz", sub: "" },
};
const KIND_LABEL = { kz: "Kill zone", session: "Sesja trwa", next: "Następna sesja", off: "Koniec sesji" };
const BIAS = { long: ["L", "LONG"], short: ["S", "SHORT"], neutral: ["N", "NEUTRAL"] };

// Ekran nie wygasza się, póki tryb jest otwarty (jeśli przeglądarka to obsługuje).
function useWakeLock(active) {
  const [on, setOn] = useState(false);
  const lockRef = useRef(null);
  const supported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const request = useCallback(async () => {
    if (!supported) return;
    try {
      lockRef.current = await navigator.wakeLock.request("screen");
      setOn(true);
      lockRef.current.addEventListener?.("release", () => setOn(false));
    } catch {
      setOn(false);
    }
  }, [supported]);
  const release = useCallback(() => {
    lockRef.current?.release?.().catch(() => {});
    lockRef.current = null;
    setOn(false);
  }, []);
  const [wanted, setWanted] = useState(true);
  useEffect(() => {
    if (!active || !wanted) return undefined;
    request();
    const onVis = () => document.visibilityState === "visible" && request();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      release();
    };
  }, [active, wanted, request, release]);
  return { supported, on, toggle: () => setWanted((w) => !w), wanted };
}

// Pierścień odliczania: postęp kill zone / sesji w kolorze sesji.
function FocusRing({ progress, size = 176, stroke = 9, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress || 0));
  return (
    <div className="wf-ring">
      <svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id="wfRingGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--sc)" stopOpacity="1" />
            <stop offset="100%" stopColor="var(--sc)" stopOpacity=".45" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--wf-track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r - stroke - 5} fill="none" stroke="var(--wf-track)" strokeWidth="1" strokeDasharray="2 6" />
        <circle
          className="wf-ring-p"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#wfRingGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="wf-ring-in">{children}</div>
    </div>
  );
}

// Mini oś dnia 00–24: wybrane sesje, kill zone (kreskowane), newsy i znacznik „teraz”.
function DayStrip({ sessions, ids, nowMin, news }) {
  const pct = (m) => `${(Math.min(1440, Math.max(0, m)) / 1440) * 100}%`;
  const list = sessions.filter((s) => !ids.length || ids.includes(s.id));
  return (
    <div className="wf-strip" aria-hidden="true">
      <div className="wf-strip-bar">
        {list.map((s) => (
          <i key={s.id} className="ses" style={{ left: pct(s.from), width: pct(s.to - s.from), "--c": s.color }} />
        ))}
        {list
          .filter((s) => s.killZone)
          .map((s) => (
            <i key={`kz-${s.id}`} className="kz" style={{ left: pct(s.killZone.from), width: pct(s.killZone.to - s.killZone.from) }} />
          ))}
        {news.map((n, i) => (
          <i key={`n-${i}`} className={`nw ${n.impact === "high" ? "hi" : ""}`} style={{ left: pct(n.minutes) }} />
        ))}
        <i className="now" style={{ left: pct(nowMin) }} />
      </div>
      <div className="wf-strip-ticks mono">
        {["00", "06", "12", "18", "24"].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

export default function WorkMode({ open, onClose, doc, dateIso, isToday = true, nowMin, sessions, news, stats, views = [], limit, stopMoney, discipline, promise, onAddNote, onEditNote, onRemoveNote, entryProps }) {
  const [tab, setTab] = useState("notes");
  const wake = useWakeLock(open);
  useEffect(() => {
    if (!open) return undefined;
    // Esc zamyka tryb, chyba że trwa edycja w polu (wtedy Esc anuluje edycję).
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && !e.target?.closest?.("input,select,textarea") && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  const ids = selectedSessionIds(doc);
  const st = focusStatus({ minutes: nowMin, sessions, ids });
  const warn = newsWarning(news, nowMin);
  const upcoming = nextNews(news, nowMin);
  const notes = Array.isArray(doc?.session_notes) ? doc.session_notes : [];
  const entriesCount = entryProps?.entries?.filter((e) => e.status !== "cancelled").length || 0;
  const room = stopRoom(stopMoney, stats.net);
  const atLimit = stats.n >= limit;

  // Plan sesji, która trwa / jest najbliższa (każda sesja ma własny bias i zasady).
  const planSid = ids.includes(st.sessionId) ? st.sessionId : ids[0] || null;
  const splan = sessionPlanOf(doc, planSid);
  const planName = sessions.find((s) => s.id === planSid)?.name || "";
  const biasList = Object.entries(splan.bias_levels).filter(([, b]) => b.bias || String(b.levels || "").trim());
  const rules = prepRulesOf(doc);
  const rulesDone = rules.filter((r) => splan.prep[r.key]).length;

  const statusTone = warn ? "is-alert" : st.kind === "kz" ? "kz" : st.kind === "session" ? "live" : "idle";

  // Przerwa po stracie i „światła” przed wejściem — tylko z danych dnia, nic nie zapisuje.
  const liveEntries = Array.isArray(doc?.live_entries) ? doc.live_entries : [];
  const brk = isToday
    ? lossBreak({ views, entries: liveEntries, nowMin, minutesOfIso: (iso) => (iso ? warsawMinutesOf(new Date(iso), dateIso) : null) })
    : { active: false };
  const gate = entryGate({
    status: st,
    newsAlert: warn,
    trades: stats.n,
    limit,
    stop: room,
    brk,
    hasBias: biasList.some(([, b]) => b.bias),
    rulesDone,
    rulesTotal: rules.length,
    openEntries: liveEntries.filter((e) => e.status === "open").length,
    isToday,
  });
  const promiseRule = promise?.rule && doc?.promise?.acknowledged !== false ? promise.rule : "";

  return createPortal(
    <div className="dz">
      <div className={`dz-work wf-root ${statusTone}`} role="dialog" aria-modal="true" aria-label="Tryb w pracy / skupienia" style={{ "--sc": st.color || "#c9c2b4" }}>
        <div className="wbox wf">
          <header className="wf-top">
            <div className="wf-title">
              <span className="wf-logo">
                <Crosshair className="ico" />
              </span>
              <div>
                <b>
                  Tryb w pracy <span>/ skupienia</span>
                </b>
                <small className="mono">
                  <span className={`wf-live${st.kind === "kz" || st.kind === "session" ? " on" : ""}`}>{st.kind === "kz" || st.kind === "session" ? "LIVE" : "PAUZA"}</span>
                  {hhmmOf(nowMin)} · czas polski
                </small>
              </div>
            </div>
            <div className="wf-actions">
              {wake.supported ? (
                <button
                  type="button"
                  className={`wf-chipbtn${wake.on ? " on" : ""}`}
                  onClick={wake.toggle}
                  aria-pressed={wake.wanted}
                  title={wake.on ? "Ekran nie wygaśnie, dopóki tryb jest otwarty" : "Włącz, żeby ekran nie wygasał"}
                >
                  <MonitorSmartphone className="ico" />
                  <span>{wake.on ? "Ekran aktywny" : "Ekran może zgasnąć"}</span>
                </button>
              ) : null}
              <button type="button" className="btn sm" onClick={onClose} aria-label="Wyjdź z trybu (Esc)">
                <X className="ico" />
                <span className="wf-hide-sm">Wyjdź</span>
              </button>
            </div>
          </header>

          <div className="wf-grid">
            <div className="wf-col">
              <section className={`wf-hero ${statusTone}`} aria-live="polite">
                <div className="wf-hero-main">
                  <FocusRing progress={st.kind === "kz" || st.kind === "session" ? st.progress : st.kind === "off" ? 1 : 0}>
                    <span className="wf-clock mono">{st.kind === "off" ? hhmmOf(nowMin) : st.leftLabel}</span>
                    <span className="wf-clock-sub">{st.kind === "off" ? "teraz" : st.kind === "next" ? "do startu" : "zostało"}</span>
                  </FocusRing>
                  <div className="wf-hero-info">
                    <div className="wf-state">
                      <span className="wf-dot" />
                      <span className="lab">{KIND_LABEL[st.kind]}</span>
                    </div>
                    <div className="wf-sname">{st.kind === "off" ? "Dzień handlowy zakończony" : st.sessionName || st.name}</div>
                    <div className="wf-sub">
                      {st.kind === "kz"
                        ? `Kill zone ${st.name} — najlepsze okno wejść`
                        : st.kind === "session"
                          ? "Sesja trwa — trzymaj się planu"
                          : st.kind === "next"
                            ? "Czas na przygotowanie i plan"
                            : "Zapisz wnioski i zamknij dzień"}
                    </div>
                    {st.kind === "kz" || st.kind === "session" ? (
                      <div className="wf-pct mono" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(st.progress * 100)}>
                        {Math.round(st.progress * 100)}% <span>za Tobą</span>
                      </div>
                    ) : null}
                    {st.next && st.kind !== "next" ? (
                      <div className="wf-next">
                        <Clock className="ico" />
                        Potem <b style={{ color: st.next.color }}>{st.next.name}</b> za <span className="mono">{st.next.inLabel}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
                <DayStrip sessions={sessions} ids={ids} nowMin={nowMin} news={news} />
              </section>

              <section className={`wf-gate ${gate.level}`} aria-live="polite">
                <div className="wf-gate-head">
                  <span className="wf-light" aria-hidden="true">
                    <i className={gate.level === "stop" ? "on" : ""} />
                    <i className={gate.level === "wait" ? "on" : ""} />
                    <i className={gate.level === "go" ? "on" : ""} />
                  </span>
                  <div>
                    <span className="lab">Czy mogę wejść?</span>
                    <b>{GATE[gate.level].title}</b>
                    <small>{gate.reason || GATE[gate.level].sub}</small>
                  </div>
                </div>
                {brk.active ? (
                  <div className="wf-break" role="timer">
                    <Coffee className="ico" />
                    <div>
                      <b>
                        Przerwa po stracie · <span className="mono">{brk.leftLabel}</span>
                      </b>
                      <small>Wstań, odetchnij, zapisz notatkę. Bez nowych pozycji do {hhmmOf(brk.since + 15)}.</small>
                      <i className="wf-bar">
                        <i style={{ width: `${brk.progress * 100}%`, background: "var(--warn)" }} />
                      </i>
                    </div>
                  </div>
                ) : null}
                <ul className="wf-checks">
                  {gate.checks.map((c) => (
                    <li key={c.key} className={c.state}>
                      <span className="ci-ic" aria-hidden="true">
                        {c.state === "ok" ? <Check className="ico" /> : c.state === "warn" ? "!" : <X className="ico" />}
                      </span>
                      {c.label}
                    </li>
                  ))}
                </ul>
              </section>

              {warn ? (
                <div className="wf-news is-alert" role="alert">
                  <AlertTriangle className="ico" />
                  <span>
                    <b>
                      {warn.time} {warn.cur} {warn.name}
                    </b>
                    <small>Bez nowych pozycji 15 min przed i po publikacji</small>
                  </span>
                </div>
              ) : upcoming ? (
                <div className="wf-news">
                  <AlertTriangle className="ico" />
                  <span>
                    Następny news{" "}
                    <b>
                      {upcoming.time} {upcoming.cur} {upcoming.name}
                    </b>
                  </span>
                </div>
              ) : null}


              <section className="wf-plan">
                <div className="wf-ph">
                  <span className="lab">Plan{planName ? ` · ${planName}` : ""}</span>
                  <span className={`mono ${rulesDone === rules.length ? "pos" : "mut"}`}>
                    zasady {rulesDone}/{rules.length}
                  </span>
                </div>
                {biasList.length ? (
                  <div className="wf-bias">
                    {biasList.map(([pair, b]) => (
                      <div key={pair}>
                        <b className="mono">{pair}</b>
                        {b.bias ? <span className={`dir ${BIAS[b.bias][0]}`}>{BIAS[b.bias][1]}</span> : <span className="mut">—</span>}
                        <span className="mono mut">{b.levels}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mut">Bias dla tej sesji nieustalony — uzupełnij w kroku Plan.</p>
                )}
                {splan.plan_sentence.trim() ? <p className="wf-sentence">„{splan.plan_sentence.trim()}”</p> : null}
              </section>

              {promiseRule ? (
                <section className="wf-promise">
                  <Pin className="ico" />
                  <div>
                    <span className="lab">Zasada dnia · Twoja obietnica</span>
                    <b>{promiseRule}</b>
                  </div>
                </section>
              ) : null}
            </div>

            <div className="wf-col">
              <section className="wf-stats">
                <div>
                  <span>Wynik</span>
                  <b className={`mono ${stats.n ? (stats.net >= 0 ? "pos" : "neg") : ""}`}>{stats.n ? fmtMoney(stats.net) : "$0"}</b>
                  <small className="mono">{stats.rCount ? fmtR(stats.r) : "—"}</small>
                </div>
                <div className={atLimit ? "warnbox" : ""}>
                  <span>Transakcje</span>
                  <b className="mono">
                    {stats.n}
                    <em> / {limit}</em>
                  </b>
                  <i className="wf-bar">
                    <i style={{ width: `${Math.min(100, (stats.n / Math.max(1, limit)) * 100)}%`, background: atLimit ? "var(--warn)" : "var(--accent)" }} />
                  </i>
                </div>
                <div>
                  <span>Do stopu dziennego</span>
                  <b className="mono">{room.left == null ? "—" : fmtMoney(room.left, { sign: false })}</b>
                  <i className="wf-bar">
                    <i style={{ width: `${room.used * 100}%`, background: room.used >= 0.75 ? "var(--loss)" : room.used >= 0.5 ? "var(--warn)" : "var(--win)" }} />
                  </i>
                </div>
                <div>
                  <span>Dyscyplina</span>
                  <b className="mono" style={{ color: toneColor(discipline.score) }}>
                    {discipline.score}%
                  </b>
                  <small>
                    {discipline.done} z {discipline.total} zasad
                  </small>
                </div>
              </section>

              <div className="wtabs seg" role="tablist" aria-label="Notatki i wejścia">
                <button type="button" role="tab" className={tab === "notes" ? "on N" : ""} aria-selected={tab === "notes"} onClick={() => setTab("notes")}>
                  Notatki ({notes.length})
                </button>
                {entryProps ? (
                  <button type="button" role="tab" className={tab === "entries" ? "on N" : ""} aria-selected={tab === "entries"} onClick={() => setTab("entries")}>
                    Wejścia ({entriesCount})
                  </button>
                ) : null}
              </div>
              {tab === "entries" && entryProps ? (
                <LiveEntries {...entryProps} big />
              ) : (
                <>
                  <div className="wnote">
                    <NoteComposer dateIso={dateIso} onAdd={onAddNote} big />
                    <div className="wq">
                      {QUICK_NOTES.slice(0, 4).map((q) => (
                        <button key={q} type="button" onClick={() => onAddNote(q, "")}>
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="wlog">
                    <NotesList notes={notes} dateIso={dateIso} onEdit={onEditNote} onRemove={onRemoveNote} newestFirst empty="Brak notatek z tej sesji." />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
