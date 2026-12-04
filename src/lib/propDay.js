// Dzień firmy prop (reset o day_reset_time w strefie day_reset_tz) — TYLKO dla strażnika konta.
// Nie zastępuje tradeDayKey ani dni w statystykach/dzienniku. Czyste funkcje, Intl bez I/O.

const DEFAULT_SOURCE_ZONE = "Europe/Warsaw";
const HHMM = /^(\d{1,2}):(\d{2})/;

function partsIn(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map = {};
  for (const part of fmt.formatToParts(date)) map[part.type] = part.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function offsetMs(date, timeZone) {
  const p = partsIn(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
}

const pad = (n) => String(n).padStart(2, "0");
const keyOfUtcDate = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** Czy strefa jest znana Intl (zła strefa = brak dnia firmy, liczymy jak dziennik). */
export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return Boolean(timeZone);
  } catch {
    return false;
  }
}

/** "HH:MM" → minuty od północy albo null. */
export function resetMinutes(value) {
  const match = HHMM.exec(String(value || "").trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Ściana zegara (YYYY-MM-DD + HH:MM[:SS]) w strefie timeZone → Date (UTC). */
export function wallTimeToInstant(dateIso, time, timeZone = DEFAULT_SOURCE_ZONE) {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateIso || ""));
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(time || "").trim());
  if (!d || !t) return null;
  const guess = new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]), Number(t[3] || 0)));
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_SOURCE_ZONE;
  const first = offsetMs(guess, zone);
  let instant = new Date(guess.getTime() - first);
  const second = offsetMs(instant, zone);
  if (second !== first) instant = new Date(guess.getTime() - second);
  return instant;
}

/** Ustawienia dnia firmy z konta albo null, gdy konto nie ma day_reset_time (dzień jak w dzienniku). */
export function firmDayConfig(account) {
  const minutes = resetMinutes(account?.day_reset_time);
  if (minutes == null) return null;
  const tz = String(account?.day_reset_tz || "").trim();
  return { minutes, timeZone: isValidTimeZone(tz) ? tz : "Europe/Warsaw" };
}

/**
 * Dzień firmy dla chwili `instant`. Konwencja: reset przed 12:00 (np. 00:00, 06:00) → dzień ma datę
 * swojego początku; reset od 12:00 (np. 17:00 NY, 23:00) → dzień ma datę swojego końca (wieczór = jutro).
 */
export function firmDayKeyOfInstant(instant, config) {
  if (!(instant instanceof Date) || Number.isNaN(instant.getTime()) || !config) return "";
  const p = partsIn(instant, config.timeZone);
  const minutes = p.hour * 60 + p.minute;
  const base = new Date(Date.UTC(p.year, p.month - 1, p.day));
  if (config.minutes >= 720) {
    if (minutes >= config.minutes) base.setUTCDate(base.getUTCDate() + 1);
  } else if (minutes < config.minutes) {
    base.setUTCDate(base.getUTCDate() - 1);
  }
  return keyOfUtcDate(base);
}

/**
 * Dzień firmy dla transakcji: data zamknięcia (close_date || date) + exit_time, zapisane w strefie
 * sourceZone (ustawienie „strefa godzin w transakcjach”). Bez godziny zamknięcia → data jak w dzienniku.
 */
export function firmDayKeyOfTrade(trade, config, { sourceZone = DEFAULT_SOURCE_ZONE } = {}) {
  const rawDate = String(trade?.close_date || trade?.date || "");
  const dateKey = rawDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  if (!config) return dateKey;
  const inlineTime = /T(\d{1,2}:\d{2}(?::\d{2})?)/.exec(rawDate)?.[1];
  const time = trade?.exit_time || trade?.close_time || inlineTime;
  if (!time) return dateKey;
  const instant = wallTimeToInstant(dateKey, time, sourceZone);
  return instant ? firmDayKeyOfInstant(instant, config) : dateKey;
}
