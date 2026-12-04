// Run: node --test src/lib/propAccountFields.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as f from "./propAccountFields.js";

test("formularz: nowe konto bez pól prop → nic nie zapisuje", () => {
  const state = { name: "A", ...f.propFormState(null) };
  assert.deepEqual(f.propFieldsPayload(state, null), {});
  assert.equal("prop_firm" in f.withoutPropFields(state), false);
  assert.equal("prop_costs" in f.withoutPropFields(state), false);
  assert.equal(f.withoutPropFields(state).name, "A");
});

test("formularz: zapis pól, strefa tylko z godziną resetu", () => {
  const state = { ...f.propFormState(null), prop_firm: " FTMO ", drawdown_type: "trailing", day_reset_tz: "Europe/Prague" };
  assert.deepEqual(f.propFieldsPayload(state, null), { prop_firm: "FTMO", drawdown_type: "trailing" });
  const withTime = { ...state, day_reset_time: "17:00", day_reset_tz: "" };
  assert.equal(f.propFieldsPayload(withTime, null).day_reset_tz, "Europe/Warsaw");
  assert.equal(f.propFieldsPayload({ ...state, day_reset_time: "7" }, null).day_reset_time, undefined);
});

test("formularz: edycja czyści pole ustawione wcześniej (null), nie rusza nieistniejących", () => {
  const account = { id: "a1", prop_firm: "FTMO", day_reset_time: "00:00", day_reset_tz: "Europe/Prague" };
  const state = { ...f.propFormState(account), prop_firm: "", day_reset_time: "" };
  const out = f.propFieldsPayload(state, account);
  assert.equal(out.prop_firm, null);
  assert.equal(out.day_reset_time, null);
  assert.equal(out.day_reset_tz, null);
  assert.equal("drawdown_type" in out, false);
  assert.equal("prop_costs" in out, false);
});

test("formularz: koszty — tylko kwoty > 0, liczby, wyczyszczenie listy", () => {
  const state = {
    ...f.propFormState(null),
    prop_costs: [
      { id: "c1", type: "challenge", amount: "99.9", currency: "USD", date: "2026-11-01", note: " 10k " },
      { id: "c2", type: "reset", amount: "", currency: "USD", date: "", note: "" },
      { id: "c3", type: "weird", amount: "-50", currency: "", date: "", note: "" },
    ],
  };
  assert.deepEqual(f.propFieldsPayload(state, null).prop_costs, [
    { id: "c1", type: "challenge", amount: 99.9, currency: "USD", date: "2026-11-01", note: "10k" },
    { id: "c3", type: "fee", amount: 50, currency: "USD", date: "", note: "" },
  ]);
  const account = { id: "a1", prop_costs: [{ id: "c1", type: "fee", amount: 5 }] };
  assert.deepEqual(f.propFieldsPayload({ ...f.propFormState(account), prop_costs: [] }, account).prop_costs, []);
  assert.equal(f.propFormState(account).prop_costs[0].amount, "5");
});

test("grupy challenge'u: opcje, korzeń grupy i członkowie", () => {
  const accounts = [
    { id: "p1", name: "Faza 1", account_type: "Challenge" },
    { id: "p2", name: "Faza 2", account_type: "Challenge", challenge_group_id: "p1" },
    { id: "f1", name: "Funded", account_type: "Funded" },
    { id: "d1", name: "Demo", account_type: "Demo" },
  ];
  const options = f.challengeGroupOptions(accounts, "f1");
  assert.deepEqual(options, [{ value: "p1", names: ["Faza 1", "Faza 2"] }]);
  assert.equal(f.accountGroupId(accounts[0], accounts), "p1");
  assert.equal(f.accountGroupId(accounts[2], accounts), "");
  assert.deepEqual(f.groupMembers(accounts, "p1").map((a) => a.id), ["p1", "p2"]);
  assert.equal(f.isPropAccount(accounts[3]), false);
  assert.equal(f.isPropAccount({ account_type: "Live", prop_costs: [{ amount: 1 }] }), true);
});
