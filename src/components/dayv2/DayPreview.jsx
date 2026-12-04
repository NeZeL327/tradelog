// Podgląd zapisanego dnia — tylko odczyt (panel boczny / pełny ekran na telefonie). Esc i krzyżyk zamykają.
// Dane składa dayPreviewModel (src/lib/dayPreview.js); nic tu nie zapisuje.
import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { Eye, Pencil, X } from "lucide-react";
import { dayPreviewModel } from "@/lib/dayPreview";
import { fmtMoney, fmtR } from "@/lib/dayFlow";
import { ScoreRing, toneColor } from "./parts";
import { TradeTable } from "./StepImport";

const dateOf = (iso) => new Date(`${iso}T12:00:00`);
const pct = (v) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);
const rTone = (r) =>
  r == null ? "mut" : r > 0 ? "pos" : r < 0 ? "neg" : "mut";

function BiasList({ list }) {
  return (
    <div className="pvbias">
      {list.map((b) => (
        <div key={b.pair}>
          <b className="mono">{b.pair}</b>
          {b.bias ? (
            <span
              className={`dir ${b.bias === "long" ? "L" : b.bias === "short" ? "S" : "N"}`}
            >
              {b.biasLabel.toUpperCase()}
            </span>
          ) : (
            <span className="mut">—</span>
          )}
          <span className="mono mut">{b.levels || ""}</span>
        </div>
      ))}
    </div>
  );
}

function Section({ title, children, right }) {
  return (
    <section className="pvsec">
      <div className="pvsh">
        <span className="lab">{title}</span>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function DayPreview({
  open,
  onClose,
  plan,
  views,
  dateIso,
  accountLabel,
  strategies = [],
  onEdit,
}) {
  const closeRef = useRef(null);
  const model = useMemo(
    () => (open ? dayPreviewModel(plan, views, { dateIso }) : null),
    [open, plan, views, dateIso],
  );

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !model) return null;
  const { stats: s, plan: pp, summary: sum, has } = model;
  const iso = model.date || dateIso;
  const rawTitle = iso
    ? format(dateOf(iso), "EEEE, d MMMM yyyy", { locale: pl })
    : "Dzień";
  const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
  const nameOf = (id) =>
    strategies.find((x) => String(x.id) === String(id))?.name || "";

  return createPortal(
    <div className="dz">
      <div
        className="dz-pv"
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      >
        <div
          className="pvbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Podgląd dnia ${iso || ""}`}
        >
          <header className="pvtop">
            <div className="pvtt">
              <span className="lab">
                <Eye className="ico" style={{ width: 14, height: 14 }} />
                Podgląd dnia · tylko odczyt
              </span>
              <h2>{title}</h2>
              <div className="pvmeta">
                {accountLabel ? <span>{accountLabel}</span> : null}
                <span className={`tag ${model.closed ? "open" : "soon"}`}>
                  {model.closed ? "zamknięty" : "otwarty"}
                </span>
              </div>
            </div>
            <button
              ref={closeRef}
              type="button"
              className="xbtn pvx"
              aria-label="Zamknij podgląd"
              title="Zamknij (Esc)"
              onClick={onClose}
            >
              <X className="ico" />
            </button>
          </header>

          <div className="pvbody">
            <div className="pvkpi">
              <div>
                <span>Wynik dnia</span>
                <b
                  className={`mono ${s.n ? (s.net >= 0 ? "pos" : "neg") : ""}`}
                >
                  {s.n ? fmtMoney(s.net) : "$0"}
                </b>
                <small className="mono">{s.rCount ? fmtR(s.r) : "—"}</small>
              </div>
              <div>
                <span>Transakcje</span>
                <b className="mono">{s.n}</b>
                <small>
                  <span className="pos">{s.w} W</span> ·{" "}
                  <span className="neg">{s.l} L</span>
                </small>
              </div>
              <div>
                <span>Dyscyplina</span>
                <div className="pvring">
                  <ScoreRing
                    score={model.score}
                    size={38}
                    stroke={4}
                    fontSize={11}
                    label={model.score == null ? "—" : String(model.score)}
                  />
                  <b
                    className="mono"
                    style={{
                      color:
                        model.score == null
                          ? undefined
                          : toneColor(model.score),
                    }}
                  >
                    {model.score == null ? "—" : `${model.score}%`}
                  </b>
                </div>
              </div>
              <div>
                <span>Nastrój</span>
                <b style={{ color: model.mood?.color, fontSize: 15 }}>
                  {model.mood ? model.mood.label : "—"}
                </b>
                {model.mood?.note ? <small>{model.mood.note}</small> : null}
              </div>
            </div>

            <Section title="Plan">
              {has.plan ? (
                <div className="pvgrid">
                  <div className="pvrow">
                    <span>Sesje</span>
                    <div className="pvchips">
                      {pp.sessions.length
                        ? pp.sessions.map((x) => (
                            <span
                              key={x.id}
                              className="chip"
                              style={{
                                color: x.color,
                                borderColor: `color-mix(in srgb, ${x.color} 45%, transparent)`,
                              }}
                            >
                              <i />
                              {x.name}
                            </span>
                          ))
                        : "—"}
                    </div>
                  </div>
                  {has.sessionPlans ? (
                    pp.sessionPlans.map((x) => (
                      <div className="pvrow" key={`sp-${x.id}`}>
                        <span style={{ color: x.color }}>Plan · {x.name}</span>
                        <div className="pvgrid" style={{ gap: 6 }}>
                          <p>{x.sentence || "—"}</p>
                          {x.bias.length ? (
                            <BiasList list={x.bias} />
                          ) : (
                            <span className="mut">Bias nieustalony</span>
                          )}
                          <span className="mut mono" style={{ fontSize: 12 }}>
                            zasady {x.prepDone}/{x.prepTotal}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <>
                      <div className="pvrow">
                        <span>Plan w jednym zdaniu</span>
                        <p>{pp.sentence || "—"}</p>
                      </div>
                      {pp.bias.length ? (
                        <div className="pvrow">
                          <span>Bias i poziomy</span>
                          <BiasList list={pp.bias} />
                        </div>
                      ) : null}
                    </>
                  )}
                  <div className="pvrow">
                    <span>Limity</span>
                    <div className="pvlim mono">
                      <span>
                        <i>limit</i> {pp.limits.tradeLimit ?? "—"} trans.
                      </span>
                      <span>
                        <i>ryzyko</i> {pct(pp.limits.riskPercent)}
                      </span>
                      <span>
                        <i>stop dzienny</i> {pct(pp.limits.dailyStopPercent)}
                      </span>
                    </div>
                  </div>
                  {pp.news.length ? (
                    <div className="pvrow">
                      <span>Newsy</span>
                      <ul className="pvnews">
                        {pp.news.map((n, i) => (
                          <li key={`${n.time}${n.name}${i}`}>
                            <span className="mono mut">{n.time || "—"}</span>
                            <b className="mono">{n.cur}</b>
                            <span>{n.name}</span>
                            <span
                              className={`tag ${n.impact === "high" ? "hi" : "soon"}`}
                            >
                              {n.impact === "high" ? "wysoki" : "średni"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mut">—</p>
              )}
            </Section>

            <Section
              title="Notatki z sesji"
              right={
                has.notes ? (
                  <span className="mut mono">{model.notes.length}</span>
                ) : null
              }
            >
              {has.notes ? (
                <ul className="pvnotes">
                  {model.notes.map((n) => (
                    <li key={n.id}>
                      <time className="mono">{n.time || "—"}</time>
                      <span>
                        {n.text}
                        {n.edited ? <em> · edytowana</em> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mut">—</p>
              )}
            </Section>

            <Section
              title="Wejścia w transakcje"
              right={
                has.entries ? (
                  <span className="mut mono">{model.entries.length}</span>
                ) : null
              }
            >
              {has.entries ? (
                <ul className="pventries">
                  {model.entries.map((e) => (
                    <li
                      key={e.id}
                      className={e.status === "cancelled" ? "off" : ""}
                    >
                      <span className="mono mut">{e.time || "—"}</span>
                      <b className="mono">{e.symbol}</b>
                      <span className={`dir ${e.dir}`}>
                        {e.dir === "L" ? "LONG" : "SHORT"}
                      </span>
                      <span className={`pvst ${e.status}`}>
                        {e.statusLabel}
                      </span>
                      <b className={`mono r ${rTone(e.resultR)}`}>
                        {e.resultR == null ? "—" : fmtR(e.resultR)}
                      </b>
                      {e.riskPercent != null ||
                      nameOf(e.strategyId) ||
                      e.sl ||
                      e.tp ||
                      e.note ? (
                        <small>
                          {[
                            e.riskPercent != null
                              ? `ryzyko ${pct(e.riskPercent)}`
                              : "",
                            nameOf(e.strategyId),
                            e.sl ? `SL ${e.sl}` : "",
                            e.tp ? `TP ${e.tp}` : "",
                            e.note,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mut">—</p>
              )}
            </Section>

            <Section
              title="Transakcje z dziennika"
              right={
                has.trades ? <span className="mut mono">{s.n}</span> : null
              }
            >
              {has.trades ? (
                <div className="tw pvtw">
                  <TradeTable
                    views={model.views}
                    strategies={strategies}
                    editable={false}
                  />
                </div>
              ) : (
                <p className="mut">
                  Brak transakcji w dzienniku dla tego dnia.
                </p>
              )}
            </Section>

            <Section title="Podsumowanie">
              {has.summary ? (
                <div className="pvgrid">
                  <div className="pvrow">
                    <span>Co poszło dobrze</span>
                    <p>{sum.wentWell || "—"}</p>
                  </div>
                  <div className="pvrow">
                    <span>Co poprawić</span>
                    <p>{sum.improveNext || "—"}</p>
                  </div>
                  <div className="pvrow">
                    <span>Trzymanie się planu</span>
                    <p className="mono">
                      {sum.adherence ? `${sum.adherence} / 5` : "—"}
                    </p>
                  </div>
                  {sum.tags.length ? (
                    <div className="pvrow">
                      <span>Tagi dnia</span>
                      <div className="pvchips">
                        {sum.tags.map((t) => (
                          <span
                            key={t.label}
                            className={`chip on${t.good ? " good" : ""}`}
                          >
                            <i />
                            {t.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="pvrow">
                    <span>Zasada na jutro</span>
                    <p>{sum.tomorrowRule || "—"}</p>
                  </div>
                </div>
              ) : (
                <p className="mut">—</p>
              )}
            </Section>
          </div>

          <footer className="pvfoot">
            <button type="button" className="btn" onClick={onClose}>
              Zamknij
            </button>
            {onEdit ? (
              <button
                type="button"
                className="btn pri"
                onClick={() => onEdit(iso)}
              >
                <Pencil className="ico" style={{ width: 15, height: 15 }} />
                Edytuj dzień
              </button>
            ) : null}
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  );
}
