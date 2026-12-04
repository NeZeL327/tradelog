// „Wchodzę w transakcję”: szybki zapis wejścia w trakcie sesji (para, kierunek, godzina, ryzyko, setup,
// SL/TP, notatka), potem zamknięcie z wynikiem w R albo anulowanie. Zapis w planie dnia (live_entries) —
// nie tworzy i nie zmienia transakcji w dzienniku (te przychodzą z importu / formularza).
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ENTRY_STATUS_LABEL, defaultEntryTime, entriesSummary, sortByTime } from "@/lib/dayNotes";
import { fmtMoney } from "@/lib/dayFlow";
import { lossWordKey, tradeRiskCheck } from "@/lib/propRules";

const LOSS_WORD = { guardLossOne: "strata", guardLossFew: "straty", guardLossMany: "strat" };
const CLOSE_STATUSES = ["open", "win", "loss", "be", "cancelled"];

function blankForm({ dateIso, riskPercent, pairs }) {
  return {
    symbol: "",
    direction: "long",
    time: defaultEntryTime(dateIso),
    risk_percent: riskPercent != null ? String(riskPercent) : "",
    strategy_id: "",
    sl: "",
    tp: "",
    note: "",
    status: "open",
    result_r: "",
  };
}

function formOf(entry) {
  return {
    symbol: entry.symbol || "",
    direction: entry.direction || "long",
    time: entry.time || "",
    risk_percent: entry.risk_percent != null ? String(entry.risk_percent) : "",
    strategy_id: entry.strategy_id || "",
    sl: entry.sl || "",
    tp: entry.tp || "",
    note: entry.note || "",
    status: entry.status || "open",
    result_r: entry.result_r != null ? String(entry.result_r) : "",
  };
}

/** Ocena ryzyka wejścia względem limitów konta (strażnik). */
function GuardHint({ guard, balance, riskPercent }) {
  const pct = parseFloat(String(riskPercent || "").replace(",", "."));
  const amount = balance > 0 && pct > 0 ? (balance * pct) / 100 : null;
  const check = amount ? tradeRiskCheck(guard, amount) : null;
  if (!amount) return null;
  if (!check) return <p className="ehint">Ryzyko {fmtMoney(amount, { sign: false })}.</p>;
  if (check.breach) {
    return (
      <p className="ehint stop" role="status">
        Ryzyko {fmtMoney(amount, { sign: false })} — przy stracie przekroczysz limit {check.breach === "total" ? "całkowity" : "dzienny"} konta.
      </p>
    );
  }
  const n = check.lossesAfter;
  return (
    <p className={`ehint${n <= 2 ? " warn" : ""}`} role="status">
      Ryzyko {fmtMoney(amount, { sign: false })} · po tej stracie zostanie {n} {LOSS_WORD[lossWordKey(n)]} po 1R.
    </p>
  );
}

/** Formularz nowego lub edytowanego wejścia. */
export function EntryForm({ entry, dateIso, pairs, strategies, riskPercent, guard, balance, onSave, onCancel, onDelete, big = false }) {
  const [form, setForm] = useState(() => (entry ? formOf(entry) : blankForm({ dateIso, riskPercent, pairs })));
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const closed = form.status !== "open" && form.status !== "cancelled";
  const canSave = form.symbol.trim().length > 0;
  const submit = (e) => {
    e?.preventDefault();
    if (canSave) onSave(form);
  };
  return (
    <form className={`eform${big ? " big" : ""}`} onSubmit={submit} aria-label={entry ? "Edycja wejścia" : "Nowe wejście w transakcję"}>
      <div className="egrid">
        <label className="efield">
          <span>Para</span>
          <input className="inp mono" list="dz-entry-pairs" value={form.symbol} onChange={(e) => set("symbol", e.target.value.toUpperCase())} placeholder="EURUSD" autoFocus={!entry} required />
          <datalist id="dz-entry-pairs">
            {(pairs || []).map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
        {!entry && pairs?.length ? (
          <div className="efield epairs">
            <span>Szybki wybór</span>
            <div className="qchips" style={{ marginTop: 0 }}>
              {pairs.slice(0, 6).map((p) => (
                <button key={p} type="button" className={`chip${form.symbol === p ? " sel" : ""}`} onClick={() => set("symbol", p)} aria-pressed={form.symbol === p}>
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="efield">
          <span>Kierunek</span>
          <div className="seg" role="group" aria-label="Kierunek">
            <button type="button" className={form.direction === "long" ? "on L" : ""} onClick={() => set("direction", "long")} aria-pressed={form.direction === "long"}>
              Long
            </button>
            <button type="button" className={form.direction === "short" ? "on S" : ""} onClick={() => set("direction", "short")} aria-pressed={form.direction === "short"}>
              Short
            </button>
          </div>
        </div>
        <label className="efield">
          <span>Godzina</span>
          <input type="time" className="inp mono" value={form.time} onChange={(e) => set("time", e.target.value)} />
        </label>
        <label className="efield">
          <span>Ryzyko %</span>
          <input className="inp mono" inputMode="decimal" value={form.risk_percent} onChange={(e) => set("risk_percent", e.target.value)} placeholder="1.0" />
        </label>
        <label className="efield">
          <span>Setup</span>
          <select className="inp" value={form.strategy_id} onChange={(e) => set("strategy_id", e.target.value)}>
            <option value="">—</option>
            {(strategies || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name || s.title || s.id}
              </option>
            ))}
          </select>
        </label>
        <label className="efield">
          <span>SL</span>
          <input className="inp mono" value={form.sl} onChange={(e) => set("sl", e.target.value)} placeholder="cena" />
        </label>
        <label className="efield">
          <span>TP</span>
          <input className="inp mono" value={form.tp} onChange={(e) => set("tp", e.target.value)} placeholder="cena" />
        </label>
      </div>
      <label className="efield wide">
        <span>Dlaczego wchodzę</span>
        <input className="inp" value={form.note} maxLength={500} onChange={(e) => set("note", e.target.value)} placeholder="np. Sweep Asia low + MSS na M5, wejście z FVG" />
      </label>
      {entry ? (
        <div className="egrid estatus">
          <div className="efield">
            <span>Status</span>
            <div className="seg" role="group" aria-label="Status wejścia">
              {CLOSE_STATUSES.map((s) => (
                <button key={s} type="button" className={form.status === s ? `on ${s === "win" ? "L" : s === "loss" ? "S" : "N"}` : ""} onClick={() => set("status", s)} aria-pressed={form.status === s}>
                  {ENTRY_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          {closed ? (
            <label className="efield">
              <span>Wynik (R)</span>
              <input className="inp mono" inputMode="decimal" value={form.result_r} onChange={(e) => set("result_r", e.target.value)} placeholder={form.status === "loss" ? "-1" : "2"} />
            </label>
          ) : null}
        </div>
      ) : (
        <GuardHint guard={guard} balance={balance} riskPercent={form.risk_percent} />
      )}
      <div className="eactions">
        {onDelete ? (
          <button type="button" className="btn sm danger" onClick={onDelete}>
            <Trash2 className="ico" style={{ width: 14, height: 14 }} />
            Usuń
          </button>
        ) : (
          <span />
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn sm" onClick={onCancel}>
            Anuluj
          </button>
          <button type="submit" className="btn sm pri" disabled={!canSave}>
            {entry ? "Zapisz zmiany" : "Zapisz wejście"}
          </button>
        </div>
      </div>
    </form>
  );
}

// 1 wejście, 2–4 wejścia, 5+ wejść (12–14 wejść).
const entriesWord = (n) => {
  if (n === 1) return "wejście";
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? "wejścia" : "wejść";
};

const fmtResult = (entry) => {
  if (entry.status === "open") return "otwarta";
  if (entry.status === "cancelled") return "—";
  const r = Number(entry.result_r) || 0;
  return `${r > 0 ? "+" : ""}${r.toFixed(2)}R`;
};

/** Jeden wiersz wejścia z szybkim zamknięciem (Zysk/Strata → wynik w R, BE od razu). */
function EntryRow({ entry, strategies, onEdit, onClose }) {
  const [closing, setClosing] = useState(null);
  const [value, setValue] = useState("");
  const setup = (strategies || []).find((s) => String(s.id) === String(entry.strategy_id));
  const start = (status) => {
    if (status === "be") {
      onClose(entry, "be", 0);
      return;
    }
    setClosing(status);
    setValue(status === "loss" ? "1" : "");
  };
  const confirm = () => {
    const n = parseFloat(String(value).replace(",", "."));
    if (!Number.isFinite(n)) return;
    onClose(entry, closing, closing === "loss" ? -Math.abs(n) : Math.abs(n));
    setClosing(null);
  };
  return (
    <div className={`erow ${entry.status}`}>
      <time className="mono">{entry.time || "—"}</time>
      <b className="mono">{entry.symbol}</b>
      <span className={`dir ${entry.direction === "short" ? "S" : "L"}`}>{entry.direction === "short" ? "S" : "L"}</span>
      <span className="esetup" title={entry.note || undefined}>
        {setup?.name || setup?.title || entry.note || "—"}
      </span>
      {closing ? (
        <span className="equick">
          <span className={closing === "loss" ? "neg" : "pos"}>{closing === "loss" ? "−" : "+"}</span>
          <input
            className="inp mono er"
            inputMode="decimal"
            value={value}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                confirm();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setClosing(null);
              }
            }}
            aria-label="Wynik w R"
            placeholder="R"
          />
          <button type="button" className="chip on" onClick={confirm}>
            OK
          </button>
          <button type="button" className="chip" onClick={() => setClosing(null)} aria-label="Anuluj">
            ✕
          </button>
        </span>
      ) : entry.status === "open" ? (
        <span className="equick">
          <button type="button" className="chip win" onClick={() => start("win")}>
            Zysk
          </button>
          <button type="button" className="chip loss" onClick={() => start("loss")}>
            Strata
          </button>
          <button type="button" className="chip" onClick={() => start("be")}>
            BE
          </button>
        </span>
      ) : (
        <span className={`eres mono ${entry.status}`}>{entry.status === "cancelled" ? ENTRY_STATUS_LABEL.cancelled : fmtResult(entry)}</span>
      )}
      <button type="button" className="xbtn edit" aria-label={`Edytuj wejście ${entry.symbol}`} title="Edytuj" onClick={() => onEdit(entry)}>
        <Pencil className="ico" style={{ width: 13, height: 13 }} />
      </button>
    </div>
  );
}

/**
 * Karta „Wejścia w transakcje”: lista + formularz (nowy / edycja).
 * onAdd(form), onUpdate(entry, changes), onRemove(entry).
 */
export function LiveEntries({ entries, dateIso, pairs, strategies, riskPercent, guard, balance, onAdd, onUpdate, onRemove, big = false, startOpen = false }) {
  const [mode, setMode] = useState(startOpen ? { type: "new" } : null);
  const list = sortByTime(entries);
  const sum = entriesSummary(entries);
  const editing = mode?.type === "edit" ? list.find((e) => e.id === mode.id) : null;

  return (
    <div className={`entries${big ? " big" : ""}`}>
      <div className="ehead">
        <div className="esum">
          <b>{sum.count}</b> {entriesWord(sum.count)}
          {sum.open ? <span className="wrn"> · {sum.open} otwarte</span> : null}
          {sum.closed ? (
            <span className={sum.r >= 0 ? "pos" : "neg"}>
              {" "}
              · {sum.r > 0 ? "+" : ""}
              {sum.r.toFixed(2)}R
            </span>
          ) : null}
        </div>
        {mode ? null : (
          <button type="button" className={`btn ${big ? "" : "sm "}pri`} onClick={() => setMode({ type: "new" })}>
            <Plus className="ico" style={{ width: 15, height: 15 }} />
            Wchodzę w transakcję
          </button>
        )}
      </div>
      {mode?.type === "new" ? (
        <EntryForm
          dateIso={dateIso}
          pairs={pairs}
          strategies={strategies}
          riskPercent={riskPercent}
          guard={guard}
          balance={balance}
          big={big}
          onSave={(form) => {
            onAdd(form);
            setMode(null);
          }}
          onCancel={() => setMode(null)}
        />
      ) : null}
      {editing ? (
        <EntryForm
          key={editing.id}
          entry={editing}
          dateIso={dateIso}
          pairs={pairs}
          strategies={strategies}
          riskPercent={riskPercent}
          guard={guard}
          balance={balance}
          big={big}
          onSave={(form) => {
            onUpdate(editing, form);
            setMode(null);
          }}
          onCancel={() => setMode(null)}
          onDelete={() => {
            onRemove(editing);
            setMode(null);
          }}
        />
      ) : null}
      {list.length ? (
        <div className="elist">
          {list.map((entry) => (
            <EntryRow key={entry.id} entry={entry} strategies={strategies} onEdit={(e) => setMode({ type: "edit", id: e.id })} onClose={(e, status, r) => onUpdate(e, { status, result_r: r })} />
          ))}
        </div>
      ) : mode ? null : (
        <div className="muted-empty">Zapisz wejście w chwili, gdy otwierasz pozycję — przed importem z platformy.</div>
      )}
    </div>
  );
}
