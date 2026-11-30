/*
 * Kalendarz ekonomiczny w górnym pasku: pary walutowe użytkownika → filtr krajów
 * dla oficjalnego widgetu TradingView „Economic Calendar” (embed-widget/events).
 * Nie odczytujemy danych z widgetu — tylko budujemy jego adres z filtrami.
 */

// Waluta → kod kraju/regionu w filtrze widgetu TradingView.
export const CURRENCY_COUNTRY = {
  USD: "us",
  EUR: "eu",
  GBP: "gb",
  JPY: "jp",
  CHF: "ch",
  CAD: "ca",
  AUD: "au",
  NZD: "nz",
  CNY: "cn",
  CNH: "cn",
};

export const DEFAULT_PAIRS = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD"];
export const MAX_PAIRS = 4;

/** "eur/usd", "EURUSD.r", "XAUUSDm" → "EURUSD" / "XAUUSD"; niepoprawne → "". */
export function normalizePair(raw) {
  const letters = String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  return letters.length >= 6 ? letters.slice(0, 6) : "";
}

/** Waluty z par, w kolejności wystąpienia, bez metali i nieznanych kodów (np. XAU). */
export function pairsToCurrencies(pairs) {
  const out = [];
  for (const p of pairs || []) {
    const pair = normalizePair(p);
    if (!pair) continue;
    for (const cur of [pair.slice(0, 3), pair.slice(3, 6)]) {
      if (CURRENCY_COUNTRY[cur] && !out.includes(cur)) out.push(cur);
    }
  }
  return out;
}

/** Kody krajów dla filtra widgetu (bez duplikatów, np. CNY i CNH → "cn"). */
export function currenciesToCountries(currencies) {
  const out = [];
  for (const cur of currencies || []) {
    const c = CURRENCY_COUNTRY[cur];
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

/**
 * Adres oficjalnego widgetu TradingView z kalendarzem.
 * importance: "0,1" = średnie i ważne, "1" = tylko ważne, "-1,0,1" = wszystkie.
 */
export function buildTvEventsUrl({ countries, importance = "0,1", locale = "pl", theme = "dark" } = {}) {
  const config = {
    colorTheme: theme,
    isTransparent: true,
    width: "100%",
    height: "100%",
    locale,
    importanceFilter: importance,
  };
  if (countries && countries.length) config.countryFilter = countries.join(",");
  return `https://s.tradingview.com/embed-widget/events/?locale=${encodeURIComponent(locale)}#${encodeURIComponent(
    JSON.stringify(config)
  )}`;
}
