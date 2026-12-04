// Tryb w pracy / skupienia — status chwili (czyste funkcje, bez zapisu).
// sessions: wynik sessionsForDate (minuty od północy, czas polski); ids: wybrane sesje dnia (puste = wszystkie).

const fmtLeft = (min) => {
  const m = Math.max(0, Math.round(min));
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m} min`;
};

/**
 * Co teraz: kill zone, sesja, czekanie na następną sesję albo koniec dnia.
 * { kind: "kz"|"session"|"next"|"off", sessionId, name, color, left, leftLabel, progress (0–1), next: { id, name, color, inMin, inLabel } | null }
 */
export function focusStatus({ minutes, sessions = [], ids = [] }) {
  const pool = ids.length ? sessions.filter((s) => ids.includes(s.id)) : sessions;
  const list = pool.length ? pool : sessions;
  const span = (from, to) => ({ left: to - minutes, progress: to > from ? Math.min(1, Math.max(0, (minutes - from) / (to - from))) : 0 });
  // następna sesja (bez tej, która właśnie trwa — kill zone NY zaczyna się przed startem sesji NY)
  const nextAfter = (currentId) => {
    const up = [...list].filter((s) => s.from > minutes && s.id !== currentId).sort((a, b) => a.from - b.from)[0];
    return up ? { id: up.id, name: up.name, color: up.color, inMin: up.from - minutes, inLabel: fmtLeft(up.from - minutes) } : null;
  };
  const next = nextAfter(null);

  const kzSession = list.find((s) => s.killZone && minutes >= s.killZone.from && minutes < s.killZone.to);
  if (kzSession) {
    const { left, progress } = span(kzSession.killZone.from, kzSession.killZone.to);
    return { kind: "kz", sessionId: kzSession.id, name: kzSession.killZone.name || `Kill zone ${kzSession.name}`, sessionName: kzSession.name, color: kzSession.color, left, leftLabel: fmtLeft(left), progress, next: nextAfter(kzSession.id) };
  }
  const open = list.filter((s) => minutes >= s.from && minutes < s.to).sort((a, b) => a.to - b.to)[0];
  if (open) {
    const { left, progress } = span(open.from, open.to);
    return { kind: "session", sessionId: open.id, name: open.name, sessionName: open.name, color: open.color, left, leftLabel: fmtLeft(left), progress, next: nextAfter(open.id) };
  }
  if (next) return { kind: "next", sessionId: next.id, name: next.name, sessionName: next.name, color: next.color, left: next.inMin, leftLabel: next.inLabel, progress: 0, next };
  return { kind: "off", sessionId: list[list.length - 1]?.id || null, name: "Po sesjach", sessionName: "", color: null, left: 0, leftLabel: "", progress: 1, next: null };
}

/** Do stopu dziennego (kwota, ile zostało) i jaka część już zużyta. */
export function stopRoom(stopMoney, net) {
  if (stopMoney == null || !(stopMoney > 0)) return { left: null, used: 0 };
  const loss = Math.max(0, -(Number(net) || 0));
  return { left: Math.max(0, stopMoney - loss), used: Math.min(1, loss / stopMoney) };
}

/* ------------------------------------------------------------------ przerwa po stracie */

const BREAK_MIN = 15;

/**
 * Przerwa po stracie: ostatnia strata dnia (zamknięta transakcja z dziennika albo wejście oznaczone „Strata”)
 * → przez breakMin minut bez nowych pozycji. Minuty w czasie polskim dnia.
 */
export function lossBreak({ views = [], entries = [], nowMin, breakMin = BREAK_MIN, minutesOfIso }) {
  const times = [];
  for (const v of views) {
    if (v?.closed && Number(v.net) < 0) {
      const m = v.exitMinutes ?? v.minutes;
      if (Number.isFinite(m)) times.push(m);
    }
  }
  for (const e of Array.isArray(entries) ? entries : []) {
    if (e?.status !== "loss") continue;
    const m = minutesOfIso ? minutesOfIso(e.updated_at || e.created_at) : null;
    if (Number.isFinite(m)) times.push(m);
  }
  const last = times.filter((m) => m <= nowMin).sort((a, b) => b - a)[0];
  if (last == null) return { active: false, left: 0, leftLabel: "", since: null, progress: 1 };
  const left = last + breakMin - nowMin;
  if (left <= 0) return { active: false, left: 0, leftLabel: "", since: last, progress: 1 };
  return { active: true, left, leftLabel: fmtLeft(left), since: last, progress: Math.min(1, Math.max(0, (nowMin - last) / breakMin)) };
}

/* ------------------------------------------------------------------ czy mogę wejść? */

/**
 * Światła przed wejściem. Każdy warunek: { key, label, state: "ok"|"warn"|"stop" }.
 * level: "stop" (nie wchodź), "wait" (ostrożnie), "go" (szukaj wejścia).
 */
export function entryGate({ status, newsAlert, trades, limit, stop, brk, hasBias, rulesDone, rulesTotal, openEntries = 0, isToday = true }) {
  const checks = [];
  const add = (key, state, label) => checks.push({ key, state, label });
  if (!isToday) add("day", "warn", "Podgląd innego dnia");
  if (status?.kind === "kz") add("window", "ok", `Kill zone ${status.sessionName || ""}`.trim());
  else if (status?.kind === "session") add("window", "warn", "Sesja, ale poza kill zone");
  else add("window", "stop", status?.kind === "next" ? `Poza sesją — ${status.name} za ${status.leftLabel}` : "Po Twoich sesjach");
  add("news", newsAlert ? "stop" : "ok", newsAlert ? `News ${newsAlert.time} ${newsAlert.cur} ${newsAlert.name}` : "Brak newsa w oknie");
  add("limit", trades >= limit ? "stop" : "ok", trades >= limit ? `Limit ${limit} transakcji osiągnięty` : `Transakcje ${trades}/${limit}`);
  if (stop?.left != null) {
    const state = stop.used >= 1 ? "stop" : stop.used >= 0.75 ? "warn" : "ok";
    add("stop", state, state === "stop" ? "Stop dzienny osiągnięty" : state === "warn" ? "Blisko stopu dziennego" : "Stop dzienny daleko");
  }
  add("break", brk?.active ? "stop" : "ok", brk?.active ? `Przerwa po stracie · ${brk.leftLabel}` : "Bez przerwy po stracie");
  add("bias", hasBias ? "ok" : "warn", hasBias ? "Bias ustalony" : "Brak biasu dla sesji");
  if (rulesTotal) add("rules", rulesDone >= rulesTotal ? "ok" : "warn", `Zasady ${rulesDone}/${rulesTotal}`);
  if (openEntries > 0) add("open", "warn", `Otwarte pozycje: ${openEntries}`);
  const level = checks.some((c) => c.state === "stop") ? "stop" : checks.some((c) => c.state === "warn") ? "wait" : "go";
  const reason = checks.find((c) => c.state === (level === "go" ? "ok" : level === "stop" ? "stop" : "warn"));
  return { level, checks, reason: level === "go" ? null : reason?.label || null };
}
