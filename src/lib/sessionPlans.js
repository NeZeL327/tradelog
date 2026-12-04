// Plan osobno dla każdej sesji (bias i poziomy, zasady przygotowania, plan w jednym zdaniu) — czyste funkcje.
// Nowe, opcjonalne pole day_plans.session_plans: { [sessionId]: { bias_levels, prep, plan_sentence } }.
// Istniejące pola bias_levels / rules_manual.prep / plan_sentence zostają i zawsze odbijają plan PIERWSZEJ
// wybranej sesji — dzięki temu wynik za dyscyplinę, „Brakuje: …” i stara strona działają bez zmian.
import { prepRulesOf } from "@/lib/dayFlow";
import { selectedSessionIds } from "@/lib/daySessions";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

function cleanBias(map) {
  const out = {};
  for (const [pair, v] of Object.entries(isObj(map) ? map : {})) {
    if (!isObj(v)) continue;
    out[pair] = { bias: ["long", "short", "neutral"].includes(v.bias) ? v.bias : null, levels: String(v.levels ?? "") };
  }
  return out;
}

// Odhaczenia zasad: { [klucz]: bool } — zostają też klucze zasad usuniętych z listy (powrót zasady = stan wraca).
function cleanPrep(prep) {
  const src = isObj(prep) ? prep : {};
  return Object.fromEntries(Object.entries(src).filter(([k]) => k).map(([k, v]) => [k, !!v]));
}

export function emptySessionPlan() {
  return { bias_levels: {}, prep: cleanPrep(null), plan_sentence: "" };
}

function cleanPlan(plan) {
  return { bias_levels: cleanBias(plan?.bias_levels), prep: cleanPrep(plan?.prep), plan_sentence: String(plan?.plan_sentence ?? "") };
}

/** Plan z istniejących pól dnia (stare dni, dzień bez wybranej sesji). */
export function legacySessionPlan(doc) {
  return cleanPlan({ bias_levels: doc?.bias_levels, prep: doc?.rules_manual?.prep, plan_sentence: doc?.plan_sentence });
}

const firstSession = (doc) => selectedSessionIds(doc)[0] || null;

/** Plan sesji id. Brak wpisu: pierwsza sesja (albo brak sesji) czyta stare pola, kolejne zaczynają od zera. */
export function sessionPlanOf(doc, id) {
  const stored = isObj(doc?.session_plans) ? doc.session_plans[id] : null;
  if (id && isObj(stored)) return cleanPlan(stored);
  if (!id || id === firstSession(doc)) return legacySessionPlan(doc);
  return emptySessionPlan();
}

/** Czy sesja ma już ustalony plan (jakikolwiek bias). */
export function sessionHasBias(doc, id) {
  return Object.values(sessionPlanOf(doc, id).bias_levels).some((b) => !!b.bias);
}

export function sessionPrepDone(doc, id) {
  const prep = sessionPlanOf(doc, id).prep;
  return prepRulesOf(doc).filter((r) => prep[r.key]).length;
}

/** Stare pola = plan pierwszej wybranej sesji (gdy ma wpis). */
export function syncLegacy(doc) {
  const first = firstSession(doc);
  const stored = first && isObj(doc?.session_plans) ? doc.session_plans[first] : null;
  if (!isObj(stored)) return doc;
  const plan = cleanPlan(stored);
  return {
    ...doc,
    bias_levels: plan.bias_levels,
    rules_manual: { ...(isObj(doc.rules_manual) ? doc.rules_manual : {}), prep: plan.prep },
    plan_sentence: plan.plan_sentence,
  };
}

// Stary dzień: plan pierwszej sesji siedzi tylko w starych polach — przenieś go do session_plans przed zmianą.
function materialize(doc) {
  const plans = isObj(doc?.session_plans) ? { ...doc.session_plans } : {};
  const first = firstSession(doc);
  if (first && !isObj(plans[first])) plans[first] = legacySessionPlan(doc);
  return plans;
}

/** Zmiana planu sesji id: updater(plan) → plan. Bez sesji zmienia stare pola dnia. */
export function updateSessionPlan(doc, id, updater) {
  if (!id) {
    const next = cleanPlan(updater(legacySessionPlan(doc)));
    return {
      ...doc,
      bias_levels: next.bias_levels,
      rules_manual: { ...(isObj(doc?.rules_manual) ? doc.rules_manual : {}), prep: next.prep },
      plan_sentence: next.plan_sentence,
    };
  }
  const plans = materialize(doc);
  plans[id] = cleanPlan(updater(sessionPlanOf({ ...doc, session_plans: plans }, id)));
  return syncLegacy({ ...doc, session_plans: plans });
}

export function setSessionBias(doc, id, pair, partial) {
  return updateSessionPlan(doc, id, (plan) => ({
    ...plan,
    bias_levels: { ...plan.bias_levels, [pair]: { ...(plan.bias_levels[pair] || { bias: null, levels: "" }), ...partial } },
  }));
}

export function toggleSessionPrep(doc, id, key) {
  return updateSessionPlan(doc, id, (plan) => ({ ...plan, prep: { ...plan.prep, [key]: !plan.prep[key] } }));
}

export function setSessionSentence(doc, id, text) {
  return updateSessionPlan(doc, id, (plan) => ({ ...plan, plan_sentence: text }));
}

/** Skopiuj bias i poziomy z innej sesji (zasady i zdanie zostają do odhaczenia od nowa). */
export function copySessionBias(doc, fromId, toId) {
  const from = sessionPlanOf(doc, fromId).bias_levels;
  return updateSessionPlan(doc, toId, (plan) => ({ ...plan, bias_levels: { ...from } }));
}

/**
 * Nowa lista sesji (już uporządkowana). Plan dotychczasowej pierwszej sesji trafia do session_plans;
 * gdy jedyną sesję zamieniono na inną (np. poprawka źle wybranej), nowa dostaje kopię jej planu.
 */
export function changeSessions(doc, ordered, extra = {}) {
  const oldFirst = firstSession(doc);
  const hadPlans = isObj(doc?.session_plans) && Object.keys(doc.session_plans).length > 0;
  const plans = materialize(doc);
  const newFirst = ordered[0] || null;
  // zamiana jedynej sesji na inną (np. źle wybrana) — plan przechodzi razem z nią
  const swapped = selectedSessionIds(doc).length === 1 && oldFirst && !ordered.includes(oldFirst);
  if (newFirst && !isObj(plans[newFirst])) {
    if (swapped && isObj(plans[oldFirst])) plans[newFirst] = { ...plans[oldFirst] };
    else if (hadPlans || oldFirst) plans[newFirst] = emptySessionPlan();
  }
  const next = { ...doc, ...extra, sessions: ordered };
  if (Object.keys(plans).length) next.session_plans = plans;
  return syncLegacy(next);
}
