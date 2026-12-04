// Run: node --test src/lib/sessionPlans.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis.window || { self: {}, top: {} };

async function load(entry) {
  const bundled = await build({
    entryPoints: [path.join(srcDir, entry)],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    alias: { "@": srcDir },
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
}

const sp = await load("lib/sessionPlans.js");
const flow = await load("lib/dayFlow.js");

const legacyDay = {
  sessions: ["london"],
  bias_levels: { EURUSD: { bias: "long", levels: "PDH" } },
  rules_manual: { prep: { htf_bias: true, liquidity: true }, screens: true },
  plan_sentence: "Sweep Asia low",
};

test("stary dzień: pierwsza sesja czyta stare pola, kolejna zaczyna od zera", () => {
  const doc = { ...legacyDay, sessions: ["london", "nyam"] };
  assert.equal(sp.sessionPlanOf(doc, "london").bias_levels.EURUSD.bias, "long");
  assert.equal(sp.sessionPlanOf(doc, "london").prep.htf_bias, true);
  assert.equal(sp.sessionPlanOf(doc, "london").plan_sentence, "Sweep Asia low");
  assert.deepEqual(sp.sessionPlanOf(doc, "nyam"), sp.emptySessionPlan());
  assert.equal(sp.sessionHasBias(doc, "nyam"), false);
  assert.equal(sp.sessionPrepDone(doc, "london"), 2);
});

test("bias NY ustawiany osobno — Londyn i stare pola bez zmian", () => {
  let doc = { ...legacyDay, sessions: ["london", "nyam"] };
  doc = sp.setSessionBias(doc, "nyam", "EURUSD", { bias: "short" });
  doc = sp.setSessionBias(doc, "nyam", "EURUSD", { levels: "NY high" });
  doc = sp.toggleSessionPrep(doc, "nyam", "calendar");
  doc = sp.setSessionSentence(doc, "nyam", "Short po newsie");
  assert.deepEqual(doc.session_plans.nyam.bias_levels.EURUSD, { bias: "short", levels: "NY high" });
  assert.equal(doc.session_plans.nyam.prep.calendar, true);
  assert.equal(doc.session_plans.london.bias_levels.EURUSD.bias, "long"); // przeniesiony ze starych pól
  // stare pola = plan Londynu (pierwszej sesji) → dyscyplina i „Brakuje” liczą się jak dotąd
  assert.equal(doc.bias_levels.EURUSD.bias, "long");
  assert.equal(doc.plan_sentence, "Sweep Asia low");
  assert.equal(doc.rules_manual.screens, true);
  assert.equal(flow.prepChecks(doc).filter((c) => c.ok).length, 2);
});

test("zmiana pierwszej sesji przepisuje stare pola z jej planu", () => {
  let doc = { ...legacyDay, sessions: ["london", "nyam"] };
  doc = sp.setSessionBias(doc, "london", "GBPUSD", { bias: "short" });
  doc = sp.setSessionBias(doc, "nyam", "XAUUSD", { bias: "long" });
  assert.equal(doc.bias_levels.GBPUSD.bias, "short");
  doc = sp.changeSessions(doc, ["nyam"]);
  assert.deepEqual(Object.keys(doc.bias_levels), ["XAUUSD"]);
  assert.equal(doc.plan_sentence, "");
  assert.equal(doc.session_plans.london.bias_levels.GBPUSD.bias, "short"); // Londyn zachowany
  doc = sp.changeSessions(doc, ["london", "nyam"]);
  assert.equal(doc.bias_levels.EURUSD.bias, "long");
});

test("dodanie sesji: nowa bez planu, pierwsza zostaje", () => {
  const doc = sp.changeSessions(legacyDay, ["london", "nypm"], { mapping_session: "london" });
  assert.equal(doc.mapping_session, "london");
  assert.equal(doc.session_plans.london.bias_levels.EURUSD.bias, "long");
  assert.equal(doc.session_plans.nypm, undefined);
  assert.deepEqual(sp.sessionPlanOf(doc, "nypm"), sp.emptySessionPlan());
  assert.equal(doc.bias_levels.EURUSD.bias, "long");
});

test("zamiana jedynej sesji (źle wybrana) przenosi plan", () => {
  const doc = sp.changeSessions(legacyDay, ["nyam"]);
  assert.equal(doc.session_plans.nyam.bias_levels.EURUSD.bias, "long");
  assert.equal(doc.bias_levels.EURUSD.bias, "long");
});

test("nowy dzień bez sesji: zmiany w starych polach, bez session_plans", () => {
  let doc = { status: "draft" };
  doc = sp.setSessionBias(doc, null, "EURUSD", { bias: "neutral" });
  assert.equal(doc.bias_levels.EURUSD.bias, "neutral");
  assert.equal(doc.session_plans, undefined);
  doc = sp.changeSessions(doc, ["london"]);
  assert.equal(doc.session_plans, undefined); // pierwsza sesja dalej czyta stare pola
  assert.equal(sp.sessionPlanOf(doc, "london").bias_levels.EURUSD.bias, "neutral");
});

test("kopiowanie biasu z Londynu do NY", () => {
  let doc = { ...legacyDay, sessions: ["london", "nyam"] };
  doc = sp.copySessionBias(doc, "london", "nyam");
  assert.equal(doc.session_plans.nyam.bias_levels.EURUSD.levels, "PDH");
  assert.equal(!!doc.session_plans.nyam.prep.htf_bias, false);
});

test("własne zasady przygotowania: liczone per sesja, stare dni bez zmian", () => {
  // stary dzień bez prep_rules — 5 domyślnych zasad, wynik jak dotąd
  assert.deepEqual(flow.prepChecks(legacyDay).map((c) => c.key), flow.PREP_RULES.map((r) => r.key));
  assert.equal(flow.prepChecks(legacyDay).filter((c) => c.ok).length, 2);
  const rules = [
    { key: "htf_bias", title: "Bias H4 zgodny z D1", hint: "" },
    { key: "r_news", title: "Brak newsów 30 min", hint: "kalendarz" },
    { key: "", title: "bez klucza" },
    { key: "r_news", title: "duplikat" },
  ];
  assert.deepEqual(flow.normalizePrepRules(rules).map((r) => r.key), ["htf_bias", "r_news"]);
  assert.equal(flow.normalizePrepRules([]), null);
  let doc = { ...legacyDay, sessions: ["london", "nyam"], prep_rules: rules };
  assert.equal(flow.prepChecks(doc).length, 2);
  assert.equal(flow.prepChecks(doc).filter((c) => c.ok).length, 1); // htf_bias odhaczony w Londynie
  doc = sp.toggleSessionPrep(doc, "nyam", "r_news");
  assert.equal(sp.sessionPrepDone(doc, "nyam"), 1);
  assert.equal(sp.sessionPrepDone(doc, "london"), 1);
  assert.equal(flow.planMissing(doc, ["EURUSD"]).includes("zasady 1/2"), true);
});
