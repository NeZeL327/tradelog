// Opcjonalne pola konta prop (Strażnik + Prawdziwy P&L). Brak pola = dotychczasowe zachowanie.
// Tu tylko przygotowanie danych formularza do zapisu — bez dostępu do Firestore.

export const PROP_TEXT_KEYS = Object.freeze([
  "prop_firm",
  "prop_phase",
  "drawdown_type",
  "daily_loss_base",
  "day_reset_time",
  "day_reset_tz",
  "challenge_group_id",
]);

export const PROP_PHASES = Object.freeze(["phase1", "phase2", "funded"]);
export const DRAWDOWN_TYPES = Object.freeze(["static", "trailing", "eod_trailing"]);
export const DAILY_LOSS_BASES = Object.freeze(["initial", "day_start_balance"]);
export const COST_TYPES = Object.freeze(["challenge", "reset", "fee", "payout"]);
export const DEFAULT_RESET_TZ = "Europe/Warsaw";
export const RESET_TIME_ZONES = Object.freeze([
  "Europe/Warsaw",
  "Europe/Prague",
  "Europe/London",
  "Europe/Athens",
  "Etc/GMT-2",
  "Etc/GMT-3",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "Asia/Dubai",
]);

/** Typy konta, przy których formularz pokazuje sekcje prop. */
export const isPropAccountType = (type) => type === "Challenge" || type === "Funded";

/** Konto traktowane jako prop (typ Challenge/Funded albo ma wpisane koszty). */
export const isPropAccount = (account) =>
  isPropAccountType(account?.account_type) || (Array.isArray(account?.prop_costs) && account.prop_costs.length > 0);

/** Stan formularza dla pól prop (puste stringi = nieustawione). */
export function propFormState(account) {
  const state = {};
  for (const key of PROP_TEXT_KEYS) state[key] = account?.[key] != null ? String(account[key]) : "";
  state.prop_costs = Array.isArray(account?.prop_costs)
    ? account.prop_costs.map((cost) => ({
      id: String(cost?.id || newCostId()),
      type: COST_TYPES.includes(cost?.type) ? cost.type : "fee",
      amount: cost?.amount != null ? String(cost.amount) : "",
      currency: String(cost?.currency || account?.currency || "USD"),
      date: String(cost?.date || ""),
      note: String(cost?.note || ""),
    }))
    : [];
  return state;
}

export function newCostId() {
  return `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function newGroupId() {
  return `grp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Usuwa pola prop ze stanu formularza (żeby nie zapisać pustych stringów). */
export function withoutPropFields(formData) {
  const rest = { ...formData };
  for (const key of PROP_TEXT_KEYS) delete rest[key];
  delete rest.prop_costs;
  return rest;
}

/**
 * Pola prop do zapisu. Puste pole: pomijane przy nowym koncie, null gdy konto miało wartość (czyszczenie).
 * Strefa resetu zapisywana tylko razem z godziną resetu. Koszty: tylko wpisy z kwotą > 0.
 */
export function propFieldsPayload(formData, account = null) {
  const out = {};
  const values = {};
  for (const key of PROP_TEXT_KEYS) values[key] = String(formData?.[key] ?? "").trim();
  if (values.day_reset_time && !/^\d{2}:\d{2}$/.test(values.day_reset_time)) values.day_reset_time = "";
  if (values.day_reset_time && !values.day_reset_tz) values.day_reset_tz = DEFAULT_RESET_TZ;
  if (!values.day_reset_time) values.day_reset_tz = "";

  for (const key of PROP_TEXT_KEYS) {
    if (values[key]) out[key] = values[key];
    else if (account && account[key] != null) out[key] = null;
  }

  const costs = (Array.isArray(formData?.prop_costs) ? formData.prop_costs : [])
    .map((cost) => {
      const amount = Math.abs(parseFloat(cost?.amount));
      if (!Number.isFinite(amount) || amount <= 0) return null;
      return {
        id: String(cost.id || newCostId()),
        type: COST_TYPES.includes(cost.type) ? cost.type : "fee",
        amount: Math.round(amount * 100) / 100,
        currency: String(cost.currency || "").trim() || "USD",
        date: String(cost.date || "").trim(),
        note: String(cost.note || "").trim(),
      };
    })
    .filter(Boolean);
  if (costs.length) out.prop_costs = costs;
  else if (account && Array.isArray(account.prop_costs)) out.prop_costs = [];

  return out;
}

/**
 * Opcje wyboru grupy challenge'u dla konta currentId. Członek grupy gid: konto z challenge_group_id === gid
 * albo konto o id === gid (konto, do którego inne zostały „połączone”).
 */
export function challengeGroupOptions(accounts, currentId) {
  const current = String(currentId ?? "");
  const others = (accounts || []).filter((acc) => String(acc.id) !== current);
  const candidates = others.filter((acc) => isPropAccountType(acc.account_type) || acc.challenge_group_id);
  const byValue = new Map();
  for (const acc of candidates) {
    const value = String(acc.challenge_group_id || acc.id);
    if (!byValue.has(value)) byValue.set(value, []);
    byValue.get(value).push(acc.name || acc.account_number || String(acc.id));
  }
  // Konta-korzenie (inne wskazują na ich id) dopisz do swojej grupy.
  for (const acc of others) {
    const value = String(acc.id);
    if (byValue.has(value) && !acc.challenge_group_id) {
      const names = byValue.get(value);
      const name = acc.name || acc.account_number || value;
      if (!names.includes(name)) names.unshift(name);
    }
  }
  return [...byValue.entries()].map(([value, names]) => ({ value, names }));
}

/** Grupa, do której należy konto (własne pole albo bycie korzeniem grupy innych kont). */
export function accountGroupId(account, accounts) {
  if (account?.challenge_group_id) return String(account.challenge_group_id);
  const id = String(account?.id ?? "");
  if (!id) return "";
  return (accounts || []).some((acc) => String(acc.challenge_group_id || "") === id) ? id : "";
}

/** Konta należące do grupy gid. */
export function groupMembers(accounts, gid) {
  const key = String(gid || "");
  if (!key) return [];
  return (accounts || []).filter((acc) => String(acc.challenge_group_id || "") === key || String(acc.id) === key);
}
