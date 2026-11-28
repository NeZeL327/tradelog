import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Plus, RotateCw, X } from "lucide-react";
import { PageHeader } from "@/components/common/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/lib/AuthContext";
import { cn } from "@/lib/utils";

/*
 * Kalendarz ekonomiczny z kartami jak w przeglądarce.
 *
 * Zasady (żeby nikt nie miał podstaw prosić o usunięcie):
 *  - W ramce pokazujemy wyłącznie oficjalne widgety, które właściciel sam udostępnia do osadzania
 *    (TradingView), razem z wymaganym podpisem i linkiem do źródła.
 *  - Pełnych stron innych serwisów (Investing.com, FOREX.com, Forex Factory) nie osadzamy — tylko link
 *    „Otwórz w nowej karcie”. Nie obchodzimy żadnych blokad (Referer, X-Frame-Options).
 *  - Nic nie kopiujemy ani nie przechowujemy z cudzych stron.
 * Lista źródeł zapisuje się lokalnie w przeglądarce (localStorage), bez zmian w Firestore.
 */

const TV_CONFIG = {
  colorTheme: "dark",
  isTransparent: true,
  width: "100%",
  height: "100%",
  locale: "pl",
  importanceFilter: "0,1",
  countryFilter: "us,eu,gb,jp,de,ch,ca,au,nz",
};

const DEFAULT_SOURCES = [
  {
    id: "tradingview",
    name: "TradingView",
    // Oficjalny widget „Economic Calendar” TradingView — przeznaczony do osadzania na innych stronach.
    url: `https://s.tradingview.com/embed-widget/events/?locale=pl#${encodeURIComponent(JSON.stringify(TV_CONFIG))}`,
    openUrl: "https://pl.tradingview.com/economic-calendar/",
    attribution: { label: "Kalendarz ekonomiczny dostarcza TradingView", href: "https://pl.tradingview.com/economic-calendar/" },
  },
  {
    id: "investing",
    name: "Investing.com",
    url: "https://pl.investing.com/economic-calendar/",
    embeddable: false,
  },
  {
    id: "forexcom",
    name: "FOREX.com",
    url: "https://www.forex.com/en/market-analysis/economic-calendar/",
    embeddable: false,
  },
  {
    id: "forexfactory",
    name: "Forex Factory",
    url: "https://www.forexfactory.com/calendar",
    embeddable: false,
  },
];

// Strony, które na pewno blokują wyświetlanie w ramce — dla nich od razu pokazujemy przycisk zamiast pustej ramki.
const BLOCKED_HOSTS = ["forexfactory.com", "myfxbook.com", "fxstreet.com", "dailyfx.com", "bloomberg.com"];

function isBlockedHost(url) {
  const host = hostOf(url);
  return BLOCKED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function sameUrl(a, b) {
  const strip = (u) => String(u || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/[/#?]+$/, "").toLowerCase();
  return strip(a) === strip(b);
}

function storageKey(userId) {
  return `aikeep_econ_calendar_${userId || "guest"}`;
}

function loadState(userId) {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { sources: DEFAULT_SOURCES, activeId: DEFAULT_SOURCES[0].id };
    const parsed = JSON.parse(raw);
    let sources = Array.isArray(parsed?.sources)
      ? parsed.sources.filter((s) => s && typeof s.url === "string" && typeof s.name === "string")
      : [];
    if (!sources.length) return { sources: DEFAULT_SOURCES, activeId: DEFAULT_SOURCES[0].id };
    // Domyślne źródła zawsze bierzemy z kodu (poprawione adresy), zostawiając kolejność i nazwy użytkownika.
    sources = sources.map((s) => {
      const def = DEFAULT_SOURCES.find((d) => d.id === s.id);
      return def ? { ...def, name: s.name || def.name } : s;
    });
    const activeId = sources.some((s) => s.id === parsed.activeId) ? parsed.activeId : sources[0].id;
    return { sources, activeId };
  } catch {
    return { sources: DEFAULT_SOURCES, activeId: DEFAULT_SOURCES[0].id };
  }
}

function saveState(userId, state) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    /* brak miejsca / tryb prywatny — trudno */
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function normalizeUrl(raw) {
  const v = String(raw || "").trim();
  if (!v) return "";
  const withProto = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function Favicon({ url }) {
  const host = hostOf(url);
  const [failed, setFailed] = useState(false);
  if (!host || failed) {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-ds-s3 text-[9px] font-bold uppercase text-ds-text2">
        {host.charAt(0) || "?"}
      </span>
    );
  }
  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`}
      alt=""
      width="16"
      height="16"
      className="h-4 w-4 shrink-0 rounded-sm"
      onError={() => setFailed(true)}
    />
  );
}

export default function EconomicCalendar() {
  const { user } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState(() => ({ ...loadState(userId), ownerId: userId }));
  // Karty działają jak w przeglądarce: raz otwarta strona zostaje w pamięci (filtry, przewinięcie, zgoda na cookies)
  // i nie przeładowuje się przy każdym przełączeniu.
  const [visited, setVisited] = useState(() => new Set());
  const [loaded, setLoaded] = useState(() => new Set());
  const [reloads, setReloads] = useState({});
  const [renameId, setRenameId] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [removeId, setRemoveId] = useState(null);

  // Po zmianie użytkownika wczytujemy jego listę. Zapisujemy tylko stan należący do bieżącego
  // użytkownika — inaczej lista gościa nadpisałaby zapisane karty zalogowanej osoby.
  useEffect(() => {
    setState((prev) => (prev.ownerId === userId ? prev : { ...loadState(userId), ownerId: userId }));
  }, [userId]);

  useEffect(() => {
    if (state.ownerId !== userId) return;
    saveState(userId, { sources: state.sources, activeId: state.activeId });
  }, [userId, state]);

  const active = useMemo(
    () => state.sources.find((s) => s.id === state.activeId) || state.sources[0],
    [state]
  );

  useEffect(() => {
    if (!active?.id) return;
    setVisited((prev) => (prev.has(active.id) ? prev : new Set(prev).add(active.id)));
  }, [active?.id]);

  const frameKeyOf = (s) => `${s.id}-${reloads[s.id] || 0}`;
  const reloadActive = () => {
    if (!active) return;
    setReloads((prev) => ({ ...prev, [active.id]: (prev[active.id] || 0) + 1 }));
  };
  const markLoaded = (key) => setLoaded((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));

  const startRename = (s) => {
    setRenameId(s.id);
    setRenameValue(s.name);
  };
  const commitRename = () => {
    const name = renameValue.trim();
    if (renameId && name) {
      setState((prev) => ({
        ...prev,
        sources: prev.sources.map((s) => (s.id === renameId ? { ...s, name } : s)),
      }));
    }
    setRenameId(null);
  };

  const normalizedNewUrl = normalizeUrl(newUrl);
  const duplicate = normalizedNewUrl ? state.sources.find((s) => sameUrl(s.url, normalizedNewUrl)) : null;
  const canAdd = Boolean(normalizedNewUrl);

  const addSource = () => {
    if (!canAdd) return;
    if (duplicate) {
      // Taka strona już jest — przechodzimy do jej karty zamiast tworzyć kopię.
      setState((prev) => ({ ...prev, activeId: duplicate.id }));
    } else {
      const id = `src_${Date.now().toString(36)}`;
      const name = newName.trim() || hostOf(normalizedNewUrl) || "Strona";
      const source = { id, name, url: normalizedNewUrl, ...(isBlockedHost(normalizedNewUrl) ? { embeddable: false } : {}) };
      setState((prev) => ({ ...prev, sources: [...prev.sources, source], activeId: id }));
    }
    setNewName("");
    setNewUrl("");
    setAddOpen(false);
  };

  const confirmRemove = () => {
    setState((prev) => {
      const sources = prev.sources.filter((s) => s.id !== removeId);
      const safe = sources.length ? sources : DEFAULT_SOURCES;
      const activeId = safe.some((s) => s.id === prev.activeId) ? prev.activeId : safe[0].id;
      return { ...prev, sources: safe, activeId };
    });
    setRemoveId(null);
  };

  const resetDefaults = () =>
    setState((prev) => ({ ...prev, sources: DEFAULT_SOURCES, activeId: DEFAULT_SOURCES[0].id }));
  const loading = Boolean(active && active.embeddable !== false && !loaded.has(frameKeyOf(active)));
  const frameSources = state.sources.filter((s) => s.embeddable !== false && (visited.has(s.id) || s.id === active?.id));
  const removing = state.sources.find((s) => s.id === removeId);
  const openUrl = active?.openUrl || active?.url;

  return (
    <div className="flex w-full min-h-0 flex-col gap-3 dashboard-surface">
      <PageHeader
        title="Kalendarz ekonomiczny"
        subtitle="Oficjalny widget TradingView oraz szybkie linki do kalendarzy innych serwisów. Dodaj własne źródła."
      />

      <section className="flex min-h-[calc(100vh-190px)] flex-1 flex-col overflow-hidden rounded-ds-lg border border-ds-line bg-ds-s1">
        {/* Pasek kart jak w przeglądarce */}
        <div role="tablist" aria-label="Źródła kalendarza" className="flex items-end gap-1 overflow-x-auto border-b border-ds-line bg-ds-s2/60 px-2 pt-2">
          {state.sources.map((s) => {
            const isActive = s.id === active?.id;
            return (
              <div
                key={s.id}
                className={cn(
                  "group flex h-9 min-w-[130px] max-w-[220px] shrink-0 items-center gap-2 rounded-t-ds-md border border-b-0 px-3 text-[12px] transition-colors",
                  isActive
                    ? "border-ds-line bg-ds-s1 text-ds-text"
                    : "border-transparent text-ds-text3 hover:bg-ds-s3/60 hover:text-ds-text"
                )}
              >
                {renameId === s.id ? (
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Favicon url={s.url} />
                    <input
                      aria-label="Nazwa karty"
                      className="min-w-0 flex-1 rounded bg-ds-s2 px-1 py-0.5 font-medium text-ds-text outline-none ring-1 ring-ds-line focus:ring-ds-accent"
                      value={renameValue}
                      autoFocus
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename();
                        if (e.key === "Escape") setRenameId(null);
                      }}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    onClick={() => setState((prev) => ({ ...prev, activeId: s.id }))}
                    onDoubleClick={() => startRename(s)}
                    title={`${s.name} — ${hostOf(s.url)} (kliknij dwukrotnie, aby zmienić nazwę)`}
                  >
                    <Favicon url={s.url} />
                    <span className="truncate font-medium">{s.name}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Usuń ${s.name}`}
                  title="Usuń kartę"
                  className={cn(
                    "rounded p-0.5 text-ds-text3 hover:bg-ds-s3 hover:text-ds-text focus-visible:opacity-100 group-hover:opacity-100",
                    isActive ? "opacity-100" : "opacity-0"
                  )}
                  onClick={() => setRemoveId(s.id)}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            aria-label="Dodaj stronę"
            title="Dodaj stronę"
            className="mb-1 ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ds-text3 hover:bg-ds-s3 hover:text-ds-text"
            onClick={() => setAddOpen(true)}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Pasek adresu */}
        {active ? (
          <div className="flex items-center gap-2 border-b border-ds-line px-3 py-2">
            <button
              type="button"
              aria-label="Odśwież"
              title="Odśwież"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ds-text3 hover:bg-ds-s3 hover:text-ds-text"
              onClick={reloadActive}
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-ds-line bg-ds-s2/60 px-3 py-1 text-[12px] text-ds-text2">
              <Favicon url={active.url} />
              <span className="truncate">{hostOf(openUrl)}</span>
            </div>
            <Button asChild size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-[12px]">
              <a href={openUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                Otwórz w nowej karcie
              </a>
            </Button>
          </div>
        ) : null}

        {/* Ramka ze stroną */}
        <div className="relative flex-1 bg-ds-bg">
          {active && active.embeddable === false ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Favicon url={active.url} />
              <p className="max-w-sm text-[13px] text-ds-text2">
                Kalendarz {active.name} otwieramy bezpośrednio na stronie serwisu, w nowej karcie — bez kopiowania i
                osadzania jego treści.
              </p>
              <Button asChild size="sm" className="gap-1.5">
                <a href={openUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Otwórz {active.name}
                </a>
              </Button>
            </div>
          ) : null}
          {frameSources.map((s) => {
            const key = frameKeyOf(s);
            return (
              <iframe
                key={key}
                src={s.url}
                title={s.name}
                className={cn("absolute inset-0 h-full w-full border-0", s.id === active?.id ? "" : "hidden")}
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
                onLoad={() => markLoaded(key)}
              />
            );
          })}
          {loading ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12px] text-ds-text3">
              <RotateCw className="mr-2 h-3.5 w-3.5 animate-spin" />
              Ładowanie {active.name}…
            </div>
          ) : null}
        </div>

        {active?.attribution && active.embeddable !== false ? (
          <div className="border-t border-ds-line px-3 py-1.5 text-right text-[11px] text-ds-text3">
            <a
              href={active.attribution.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ds-text2 underline-offset-2 hover:text-ds-text hover:underline"
            >
              {active.attribution.label}
            </a>
          </div>
        ) : null}

        <p className="border-t border-ds-line px-3 py-2 text-[11px] text-ds-text3">
          Treści, nazwy i znaki należą do ich właścicieli. AiKeepTrade nie jest powiązany z tymi serwisami, a dane
          mogą być opóźnione i nie stanowią porady inwestycyjnej. Dwuklik na karcie zmienia jej nazwę.{" "}
          <button type="button" className="underline hover:text-ds-text" onClick={resetDefaults}>
            Przywróć domyślne źródła
          </button>
        </p>
      </section>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dodaj stronę z kalendarzem</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-[12px] text-ds-text2" htmlFor="econ-url">Adres strony</label>
              <Input
                id="econ-url"
                placeholder="https://..."
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addSource()}
                autoFocus
              />
            </div>
            <div className="space-y-1">
              <label className="text-[12px] text-ds-text2" htmlFor="econ-name">Nazwa karty (opcjonalnie)</label>
              <Input
                id="econ-name"
                placeholder={hostOf(normalizedNewUrl) || "np. Kalendarz banku"}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addSource()}
              />
            </div>
            <p className="text-[11px] text-ds-text3">
              Dodawaj strony, które pozwalają na osadzanie (np. oficjalne widgety). Jeśli strona się nie wyświetli, karta
              nadal otworzy ją w nowej karcie.
            </p>
            {duplicate ? (
              <p className="text-[12px] text-ds-text3">Ta strona jest już na karcie „{duplicate.name}” — przejdziemy do niej.</p>
            ) : normalizedNewUrl && isBlockedHost(normalizedNewUrl) ? (
              <p className="text-[12px] text-ds-text3">
                Ta strona nie pozwala wyświetlać się w ramce — karta pokaże przycisk do otwarcia w nowej karcie.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Anuluj</Button>
            <Button onClick={addSource} disabled={!canAdd}>{duplicate ? "Przejdź" : "Dodaj"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(removeId)} onOpenChange={(open) => !open && setRemoveId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Usunąć kartę „{removing?.name}”?</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoveId(null)}>Anuluj</Button>
            <Button variant="destructive" onClick={confirmRemove}>Usuń</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
