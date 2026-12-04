// Notatki z sesji i wejścia w transakcje na stronie Dzień — czyste funkcje (bez Firestore).
// Notatka: { id, text, tags, created_at (ISO), edited_at? } w day_plans.session_notes (pole istniejące).
// Wejście: { id, time, symbol, direction, risk_percent, strategy_id, sl, tp, note, status, result_r,
//            created_at, updated_at } w day_plans.live_entries (nowe, opcjonalne pole).
import { DAY_TZ, hhmmOf, nowInWarsaw, wallTimeToInstant, warsawMinutesOf } from "@/lib/daySessions";

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
export const NOTE_MAX = 500;
export const ENTRY_STATUSES = Object.freeze(["open", "win", "loss", "be", "cancelled"]);
export const ENTRY_STATUS_LABEL = Object.freeze({
  open: "Otwarta",
  win: "Zysk",
  loss: "Strata",
  be: "BE",
  cancelled: "Anulowana",
});

export function createLocalId(prefix = "n") {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Poprawna godzina "HH:MM" (z dopełnieniem zera) albo "". */
export function normalizeHhmm(value) {
  const match = HHMM.exec(String(value || "").trim());
  if (!match) return "";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

/** Godzina "HH:MM" dnia dateIso (czas polski) → ISO. Zła godzina → null. */
export function hhmmToIso(dateIso, hhmm) {
  const time = normalizeHhmm(hhmm);
  if (!time || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateIso || ""))) return null;
  return wallTimeToInstant(dateIso, time, DAY_TZ).toISOString();
}

/** Godzina notatki/wejścia jako "HH:MM" w czasie polskim, względem dnia dateIso. */
export function hhmmOfIso(iso, dateIso) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return "";
  const minutes = warsawMinutesOf(at, dateIso || nowInWarsaw(at).dateIso);
  if (minutes < 0 || minutes >= 1440) return hhmmOf(((minutes % 1440) + 1440) % 1440);
  return hhmmOf(minutes);
}

/**
 * Domyślna godzina nowego wpisu: dla dzisiejszego dnia teraz, dla innego dnia 12:00
 * (żeby wpis dodany wstecz nie dostał dzisiejszej daty).
 */
export function defaultEntryTime(dateIso, now = new Date()) {
  const current = nowInWarsaw(now);
  return current.dateIso === dateIso ? hhmmOf(current.minutes) : "12:00";
}

/** Moment zapisu wpisu dla dnia dateIso: podana godzina albo domyślna. */
export function stampFor(dateIso, hhmm, now = new Date()) {
  const current = nowInWarsaw(now);
  if (!normalizeHhmm(hhmm) && current.dateIso === dateIso) return now.toISOString();
  return hhmmToIso(dateIso, normalizeHhmm(hhmm) || defaultEntryTime(dateIso, now)) || now.toISOString();
}

const sameNote = (a, b) => a === b || (a?.id && b?.id && a.id === b.id);

/** Nowa notatka na dzień dateIso o godzinie hhmm (puste = teraz / 12:00). */
export function makeNote(text, { dateIso, hhmm, now = new Date() } = {}) {
  const clean = String(text || "").trim().slice(0, NOTE_MAX);
  if (!clean) return null;
  return { id: createLocalId("n"), text: clean, tags: [], created_at: stampFor(dateIso, hhmm, now) };
}

/** Lista po edycji jednej notatki (tekst i/lub godzina). Pusty tekst = bez zmian. */
export function editNote(list, target, { text, hhmm, dateIso, now = new Date() } = {}) {
  return (Array.isArray(list) ? list : []).map((note) => {
    if (!sameNote(note, target)) return note;
    const next = { ...note };
    const clean = text == null ? null : String(text).trim().slice(0, NOTE_MAX);
    if (clean) next.text = clean;
    const iso = hhmm == null ? null : hhmmToIso(dateIso, hhmm);
    if (iso) next.created_at = iso;
    next.edited_at = now.toISOString();
    if (!next.id) next.id = createLocalId("n");
    return next;
  });
}

export function removeFrom(list, target) {
  return (Array.isArray(list) ? list : []).filter((item) => !sameNote(item, target));
}

/** Notatki rosnąco po godzinie. */
export function sortByTime(list) {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) => String(a?.created_at || "").localeCompare(String(b?.created_at || "")));
}

// ─── Wejścia w transakcje (dziennik na żywo, niezależny od zapisanych transakcji) ───

const numOrNull = (value) => {
  if (value === "" || value == null) return null;
  const n = parseFloat(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/** Wejście z danych formularza; brak symbolu → null. */
export function makeEntry(form, { dateIso, now = new Date() } = {}) {
  const symbol = String(form?.symbol || "").trim().toUpperCase().slice(0, 20);
  if (!symbol) return null;
  const at = stampFor(dateIso, form?.time, now);
  return cleanEntry({ ...form, symbol, id: createLocalId("e"), created_at: at, updated_at: now.toISOString() }, dateIso);
}

/** Uporządkowane pola wejścia (liczby, dozwolone wartości, bez undefined — Firestore). */
export function cleanEntry(entry, dateIso) {
  const status = ENTRY_STATUSES.includes(entry?.status) ? entry.status : "open";
  const time = normalizeHhmm(entry?.time) || hhmmOfIso(entry?.created_at, dateIso);
  const result = numOrNull(entry?.result_r);
  return {
    id: String(entry?.id || createLocalId("e")),
    time,
    symbol: String(entry?.symbol || "").trim().toUpperCase().slice(0, 20),
    direction: entry?.direction === "short" ? "short" : "long",
    risk_percent: numOrNull(entry?.risk_percent),
    strategy_id: String(entry?.strategy_id || ""),
    sl: String(entry?.sl ?? "").trim().slice(0, 20),
    tp: String(entry?.tp ?? "").trim().slice(0, 20),
    note: String(entry?.note || "").trim().slice(0, NOTE_MAX),
    status,
    result_r: status === "open" || status === "cancelled" ? null : status === "be" ? result ?? 0 : result,
    created_at: String(entry?.created_at || new Date().toISOString()),
    updated_at: String(entry?.updated_at || entry?.created_at || new Date().toISOString()),
  };
}

/** Lista po zmianie jednego wejścia (np. zamknięcie z wynikiem, poprawka godziny). */
export function editEntry(list, target, changes, { dateIso, now = new Date() } = {}) {
  return (Array.isArray(list) ? list : []).map((entry) => {
    if (!sameNote(entry, target)) return entry;
    const merged = { ...entry, ...changes, updated_at: now.toISOString() };
    if (changes?.time != null) {
      const iso = hhmmToIso(dateIso, changes.time);
      if (iso) merged.created_at = iso;
    }
    return cleanEntry(merged, dateIso);
  });
}

/** Podsumowanie wejść: liczba (bez anulowanych), otwarte, suma R zamkniętych. */
export function entriesSummary(list) {
  const items = (Array.isArray(list) ? list : []).filter((entry) => entry?.status !== "cancelled");
  const closed = items.filter((entry) => entry.status !== "open");
  const r = closed.reduce((sum, entry) => sum + (Number(entry.result_r) || 0), 0);
  return {
    count: items.length,
    open: items.length - closed.length,
    closed: closed.length,
    r: Math.round(r * 100) / 100,
  };
}
