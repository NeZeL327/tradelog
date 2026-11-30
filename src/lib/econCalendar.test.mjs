// Run: node --test src/lib/econCalendar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTvEventsUrl,
  currenciesToCountries,
  normalizePair,
  pairsToCurrencies,
} from "./econCalendar.js";

test("normalizePair czyści zapis brokera", () => {
  assert.equal(normalizePair("eur/usd"), "EURUSD");
  assert.equal(normalizePair("EURUSD.r"), "EURUSD");
  assert.equal(normalizePair("xauusdm"), "XAUUSD");
  assert.equal(normalizePair("US30"), "");
  assert.equal(normalizePair(""), "");
});

test("pairsToCurrencies pomija metale i duplikaty", () => {
  assert.deepEqual(pairsToCurrencies(["EURUSD", "GBPUSD", "USDJPY", "XAUUSD"]), ["EUR", "USD", "GBP", "JPY"]);
  assert.deepEqual(pairsToCurrencies(["XAUUSD"]), ["USD"]);
  assert.deepEqual(pairsToCurrencies(["US30", "", null]), []);
});

test("currenciesToCountries mapuje na kody widgetu", () => {
  assert.deepEqual(currenciesToCountries(["EUR", "USD", "CNY", "CNH"]), ["eu", "us", "cn"]);
});

test("buildTvEventsUrl zawiera filtr krajów i ważności", () => {
  const url = buildTvEventsUrl({ countries: ["us", "eu"], importance: "1" });
  assert.ok(url.startsWith("https://s.tradingview.com/embed-widget/events/?locale=pl#"));
  const config = JSON.parse(decodeURIComponent(url.split("#")[1]));
  assert.equal(config.countryFilter, "us,eu");
  assert.equal(config.importanceFilter, "1");
  assert.equal(config.colorTheme, "dark");
});

test("buildTvEventsUrl bez krajów nie ustawia filtra", () => {
  const config = JSON.parse(decodeURIComponent(buildTvEventsUrl({}).split("#")[1]));
  assert.equal(config.countryFilter, undefined);
});
