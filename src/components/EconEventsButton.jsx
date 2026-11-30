import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Newspaper, Pencil, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOptionalAuth } from "@/lib/AuthContext";
import { createPageUrl } from "@/utils";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PAIRS,
  MAX_PAIRS,
  buildTvEventsUrl,
  currenciesToCountries,
  normalizePair,
  pairsToCurrencies,
} from "@/lib/econCalendar";

/*
 * Przycisk „Kalendarz” w górnym pasku: rozwija oficjalny widget TradingView z wydarzeniami
 * odfiltrowanymi po walutach z wybranych par (max 4). Danych z widgetu nie odczytujemy.
 * Pary i poziom ważności zapisują się lokalnie (localStorage) per użytkownik.
 */

const IMPORTANCE = [
  { id: "0,1", label: "Średnie i ważne" },
  { id: "1", label: "Tylko ważne" },
];

function storageKey(userId) {
  return `aikeep_econ_bar_${userId || "guest"}`;
}

function loadPrefs(userId) {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(userId)) || "null");
    const pairs = Array.isArray(parsed?.pairs)
      ? parsed.pairs.map(normalizePair).filter(Boolean).slice(0, MAX_PAIRS)
      : DEFAULT_PAIRS;
    const importance = IMPORTANCE.some((i) => i.id === parsed?.importance) ? parsed.importance : "0,1";
    return { pairs, importance };
  } catch {
    return { pairs: DEFAULT_PAIRS, importance: "0,1" };
  }
}

export default function EconEventsButton({ className = "" }) {
  const auth = useOptionalAuth();
  const userId = auth?.user?.id;
  const [prefs, setPrefs] = useState(() => ({ ...loadPrefs(userId), ownerId: userId }));
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    setPrefs((prev) => (prev.ownerId === userId ? prev : { ...loadPrefs(userId), ownerId: userId }));
  }, [userId]);

  useEffect(() => {
    if (prefs.ownerId !== userId) return;
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify({ pairs: prefs.pairs, importance: prefs.importance }));
    } catch {
      /* tryb prywatny — pomijamy */
    }
  }, [userId, prefs]);

  const currencies = useMemo(() => pairsToCurrencies(prefs.pairs), [prefs.pairs]);
  const src = useMemo(
    () => buildTvEventsUrl({ countries: currenciesToCountries(currencies), importance: prefs.importance }),
    [currencies, prefs.importance]
  );

  const draftPair = normalizePair(draft);
  const canAdd = Boolean(draftPair) && prefs.pairs.length < MAX_PAIRS && !prefs.pairs.includes(draftPair);

  const addPair = () => {
    if (!canAdd) return;
    setPrefs((prev) => ({ ...prev, pairs: [...prev.pairs, draftPair] }));
    setDraft("");
  };
  const removePair = (pair) => setPrefs((prev) => ({ ...prev, pairs: prev.pairs.filter((p) => p !== pair) }));

  const summary = currencies.length ? currencies.join(" · ") : "wszystkie waluty";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "topbar-control inline-flex h-7 shrink-0 items-center gap-2 rounded-md border border-border bg-background/40 px-2.5 text-[11px] font-semibold text-ds-text2 transition-colors hover:border-ds-accent/60 hover:text-ds-text data-[state=open]:border-ds-accent/60 data-[state=open]:text-ds-text",
            className
          )}
          aria-label={`Kalendarz ekonomiczny: ${summary}`}
          title="Najbliższe wydarzenia dla Twoich par"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400/60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-400" />
          </span>
          <Newspaper className="h-3.5 w-3.5 shrink-0 2xl:hidden" />
          <span className="hidden whitespace-nowrap 2xl:inline">Kalendarz</span>
          <span className="hidden whitespace-nowrap font-medium text-ds-text3 lg:inline">{summary}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-ds-text3" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        sideOffset={10}
        avoidCollisions
        collisionPadding={12}
        className="flex h-[min(560px,calc(100vh-90px))] w-[min(580px,calc(100vw-24px))] flex-col overflow-hidden p-0"
      >
        {/* Pary i filtr */}
        <div className="space-y-2 border-b border-ds-line px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-ds-text3">Twoje pary:</span>
            {prefs.pairs.map((p) => (
              <span
                key={p}
                className="inline-flex items-center gap-1 rounded-md border border-ds-line bg-ds-s2 px-2 py-0.5 text-[11px] font-semibold text-ds-text"
              >
                {p}
                {editing ? (
                  <button
                    type="button"
                    aria-label={`Usuń ${p}`}
                    className="rounded text-ds-text3 hover:text-ds-text"
                    onClick={() => removePair(p)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </span>
            ))}
            {editing && prefs.pairs.length < MAX_PAIRS ? (
              <span className="inline-flex items-center gap-1">
                <input
                  aria-label="Dodaj parę"
                  placeholder="np. AUDUSD"
                  value={draft}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addPair()}
                  className="h-6 w-24 rounded-md border border-ds-line bg-ds-s2 px-2 text-[11px] uppercase text-ds-text outline-none focus:border-ds-accent"
                />
                <button
                  type="button"
                  aria-label="Dodaj"
                  disabled={!canAdd}
                  onClick={addPair}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-ds-text3 hover:bg-ds-s3 hover:text-ds-text disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setEditing((v) => !v);
                setDraft("");
              }}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-ds-text3 hover:bg-ds-s3 hover:text-ds-text"
            >
              <Pencil className="h-3 w-3" />
              {editing ? "Gotowe" : "Zmień"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ds-text3">
            <span>Waluty: {currencies.length ? currencies.join(", ") : "wszystkie"}</span>
            {editing ? <span>· maks. {MAX_PAIRS} pary, metale (XAU, XAG) są pomijane</span> : null}
            <div className="ml-auto inline-flex rounded-md border border-ds-line p-0.5">
              {IMPORTANCE.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  aria-pressed={prefs.importance === i.id}
                  onClick={() => setPrefs((prev) => ({ ...prev, importance: i.id }))}
                  className={cn(
                    "rounded-sm px-2 py-0.5 text-[11px]",
                    prefs.importance === i.id ? "bg-ds-s3 text-ds-text" : "text-ds-text3 hover:text-ds-text"
                  )}
                >
                  {i.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Oficjalny widget TradingView */}
        <div className="relative min-h-0 flex-1 bg-ds-bg">
          <iframe
            key={src}
            src={src}
            title="Kalendarz ekonomiczny TradingView"
            className="absolute inset-0 h-full w-full border-0"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-ds-line px-3 py-1.5 text-[11px] text-ds-text3">
          <Link
            to={createPageUrl("EconomicCalendar")}
            onClick={() => setOpen(false)}
            className="inline-flex items-center gap-1 hover:text-ds-text"
          >
            Pełny kalendarz
            <ArrowUpRight className="h-3 w-3" />
          </Link>
          <a
            href="https://pl.tradingview.com/economic-calendar/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-ds-text2 underline-offset-2 hover:text-ds-text hover:underline"
          >
            Kalendarz ekonomiczny dostarcza TradingView
          </a>
        </div>
      </PopoverContent>
    </Popover>
  );
}
