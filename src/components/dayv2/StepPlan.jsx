// Krok 1 — Plan: obietnica z wczoraj, nastrój, limity, sesja, bias i poziomy, newsy, przygotowanie, plan w jednym zdaniu.
import { useState } from "react";
import { Check as CheckIcon, Copy, Pencil, Pin, Plus, RotateCcw, X } from "lucide-react";
import { LIMIT_BOUNDS, MOODS, PREP_RULES, PREP_RULES_MAX, baseTradeLimit, dailyStopPercent, isLimitLowered, moodLevel, normalizePrepRules, prepRulesOf, riskPercent } from "@/lib/dayFlow";
import { SESSION_PRESETS, currentOrNextSession, durationLabel, hhmmOf, legacyMappingSession, selectedSessionIds, sessionState, sessionsSummary } from "@/lib/daySessions";
import { changeSessions, copySessionBias, sessionHasBias, sessionPlanOf, sessionPrepDone, setSessionBias, setSessionSentence, toggleSessionPrep } from "@/lib/sessionPlans";
import { Check, MoodFace } from "./parts";
import SortableList from "./SortableList";
import { moveItem } from "@/lib/sortable";

const STATE_LABEL = { open: "otwarta", soon: "za chwilę", off: "zamknięta" };

function clamp(value, { min, max }) {
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

export function PromiseCard({ promise, acknowledged, onAck }) {
  if (!promise?.rule) return null;
  return (
    <div className={`card promise${acknowledged ? " ok" : ""}`}>
      <span className="pi">
        <Pin className="ico" />
      </span>
      <div className="pt">
        <span>Wczoraj obiecałeś</span>
        <b>{promise.rule}</b>
        <small>{acknowledged ? "Przypięte do dzisiejszego planu. Wieczorem zapytam, czy się udało." : `Z dnia ${promise.dateLabel} · zasada na jutro`}</small>
      </div>
      {acknowledged ? (
        <button type="button" className="btn sm" onClick={() => onAck(false)}>
          Odepnij
        </button>
      ) : (
        <button type="button" className="btn pri" onClick={() => onAck(true)}>
          Pamiętam, dziś też
        </button>
      )}
    </div>
  );
}

function LimitRule({ label, value, display, onStep }) {
  return (
    <div className="rule">
      <div className="lab">{label}</div>
      <div className="v">
        <button type="button" className="mini" onClick={() => onStep(-1)} aria-label={`${label}: mniej`}>
          −
        </button>
        <b>{display(value)}</b>
        <button type="button" className="mini" onClick={() => onStep(1)} aria-label={`${label}: więcej`}>
          +
        </button>
      </div>
    </div>
  );
}

const pctOf = (m) => `${((Math.max(0, Math.min(1440, m)) / 1440) * 100).toFixed(2)}%`;

function SessionPicker({ doc, patch, sessions, nowMin, isToday }) {
  const ids = selectedSessionIds(doc);
  const setIds = (next) => {
    const ordered = sessions.map((s) => s.id).filter((id) => next.includes(id));
    // plan (bias, zasady, zdanie) każdej sesji zostaje w session_plans — patrz src/lib/sessionPlans.js
    patch((p) =>
      changeSessions(p, ordered, {
        mapping_session: legacyMappingSession(ordered),
      }),
    );
  };
  const toggle = (id) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const sum = sessionsSummary(sessions, ids);
  return (
    <div className="card">
      <div className="ch">
        <h2>Które sesje grasz?</h2>
        <span className="h">Możesz wybrać kilka · godziny polskie · kill zone wg ICT</span>
      </div>
      <div className="sess" role="group" aria-label="Sesje">
        {sessions.map((s) => {
          const state = isToday ? sessionState(s, nowMin) : "off";
          const on = ids.includes(s.id);
          return (
            <button key={s.id} type="button" aria-pressed={on} className={`ses${on ? " on" : ""}`} style={{ "--sc": s.color }} onClick={() => toggle(s.id)}>
              <div className="top">
                <span className="nm">
                  <span className="sck" />
                  {s.name}
                </span>
                {isToday ? <span className={`tag ${state}`}>{STATE_LABEL[state]}</span> : null}
              </div>
              <span className="tm">{s.label}</span>
              <span className="mtl" aria-hidden="true">
                <i className="mb" style={{ left: pctOf(s.from), width: pctOf(s.to - s.from) }} />
                {s.killZone ? (
                  <i
                    className="mk"
                    style={{
                      left: pctOf(s.killZone.from),
                      width: pctOf(s.killZone.to - s.killZone.from),
                    }}
                  />
                ) : null}
                {isToday ? <i className="mn" style={{ left: pctOf(nowMin) }} /> : null}
              </span>
              <span className="kz">{s.hint}</span>
            </button>
          );
        })}
      </div>
      <div className="presets">
        {SESSION_PRESETS.map((p) => {
          const on = p.ids.length === ids.length && p.ids.every((id) => ids.includes(id));
          return (
            <button key={p.label} type="button" aria-pressed={on} className={`chip${on ? " on" : ""}`} onClick={() => setIds(p.ids)}>
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="ssum">
        {ids.length ? (
          <>
            Grasz: <b>{sum.names}</b> · {durationLabel(sum.minutes)} na rynku · {sum.killZones} kill zone
            {sum.gaps.length ? ` · przerwa ${sum.gaps.map((g) => `${hhmmOf(g.from)}–${hhmmOf(g.to)}`).join(", ")}` : ""}
          </>
        ) : (
          "Wybierz jedną lub kilka sesji. Możesz łączyć, np. Londyn + NY AM."
        )}
      </div>
    </div>
  );
}

function NewsEditor({ news, onChange }) {
  const [draft, setDraft] = useState({
    time: "",
    cur: "USD",
    name: "",
    impact: "high",
  });
  const add = () => {
    if (!/^\d{1,2}:\d{2}$/.test(draft.time) || !draft.name.trim()) return;
    const time = draft.time.padStart(5, "0");
    onChange([
      ...news,
      {
        time,
        cur: draft.cur.trim().toUpperCase().slice(0, 4) || "USD",
        name: draft.name.trim().slice(0, 60),
        impact: draft.impact,
      },
    ]);
    setDraft({ ...draft, time: "", name: "" });
  };
  const sorted = [...news].map((n, i) => ({ ...n, i })).sort((a, b) => a.time.localeCompare(b.time));
  return (
    <div className="card">
      <div className="ch">
        <h2>Newsy dnia</h2>
        <span className="h">Czerwone blokują wejścia 15 min przed i po · godziny polskie</span>
      </div>
      {sorted.length ? (
        <div className="newslist">
          {sorted.map((n) => (
            <div className="newsitem" key={n.i}>
              <span
                className="dm"
                style={{
                  background: n.impact === "high" ? "var(--loss)" : "var(--orange)",
                }}
              />
              <span className="mono">{n.time}</span>
              <b style={{ fontWeight: 600 }}>{n.cur}</b>
              <span style={{ flex: 1, minWidth: 0 }}>{n.name}</span>
              <button type="button" className="xbtn" aria-label={`Usuń ${n.name}`} onClick={() => onChange(news.filter((_, idx) => idx !== n.i))}>
                <X className="ico" style={{ width: 14, height: 14 }} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="muted-empty">Dodaj ważne publikacje z kalendarza ekonomicznego — pojawią się na osi dnia.</div>
      )}
      <div className="newsrow" style={{ marginTop: 10 }}>
        <input className="inp" inputMode="numeric" placeholder="14:30" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} aria-label="Godzina newsa" />
        <input className="inp" placeholder="USD" value={draft.cur} onChange={(e) => setDraft({ ...draft, cur: e.target.value })} aria-label="Waluta" />
        <input
          className="inp"
          placeholder="np. CPI m/m"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && add()}
          aria-label="Nazwa publikacji"
        />
        <div className="seg">
          <button type="button" className={draft.impact === "high" ? "on S" : ""} onClick={() => setDraft({ ...draft, impact: "high" })}>
            Wysoki
          </button>
          <button type="button" className={draft.impact === "med" ? "on N" : ""} onClick={() => setDraft({ ...draft, impact: "med" })}>
            Średni
          </button>
        </div>
        <button type="button" className="btn sm" onClick={add}>
          <Plus className="ico" />
          Dodaj
        </button>
      </div>
    </div>
  );
}

const newRuleKey = () => `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// Edycja listy zasad przygotowania (szkic lokalny, zapis przyciskiem). Lista jest wspólna dla sesji,
// odhaczenia są osobne dla każdej sesji.
function PrepRulesEditor({ rules, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => rules.map((r) => ({ ...r })));
  const [title, setTitle] = useState("");
  const set = (i, partial) => setDraft((list) => list.map((r, j) => (j === i ? { ...r, ...partial } : r)));
  const add = () => {
    const t = title.trim();
    if (!t || draft.length >= PREP_RULES_MAX) return;
    setDraft((list) => [...list, { key: newRuleKey(), title: t.slice(0, 80), hint: "" }]);
    setTitle("");
  };
  const clean = normalizePrepRules(draft);
  return (
    <div className="pedit">
      <SortableList
        className="pedit-list"
        items={draft}
        keyOf={(r) => r.key}
        label="zasada"
        onMove={(from, to) => setDraft((list) => moveItem(list, from, to))}
        renderItem={(r, i) => (
          <div className="prow">
            <span className="pnum mono">{i + 1}</span>
            <div className="pfields">
              <input className="inp" value={r.title} maxLength={80} placeholder="Nazwa zasady" onChange={(e) => set(i, { title: e.target.value })} aria-label={`Zasada ${i + 1}`} />
              <input
                className="inp sub"
                value={r.hint}
                maxLength={120}
                placeholder="Podpowiedź (opcjonalnie)"
                onChange={(e) => set(i, { hint: e.target.value })}
                aria-label={`Podpowiedź do zasady ${i + 1}`}
              />
            </div>
            <button type="button" className="xbtn" data-nodrag aria-label={`Usuń zasadę ${i + 1}`} title="Usuń" onClick={() => setDraft((list) => list.filter((_, j) => j !== i))}>
              <X className="ico" style={{ width: 14, height: 14 }} />
            </button>
          </div>
        )}
      />
      {draft.length < PREP_RULES_MAX ? (
        <div className="padd">
          <input
            className="inp"
            value={title}
            maxLength={80}
            placeholder="Nowa zasada, np. Bias H4 zgodny z D1"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            aria-label="Nowa zasada"
          />
          <button type="button" className="btn sm" onClick={add} disabled={!title.trim()}>
            <Plus className="ico" />
            Dodaj
          </button>
        </div>
      ) : null}
      <p className="phint">
        Kolejność zmienisz, przeciągając kafelek (przytrzymaj lewy przycisk myszy). Lista jest wspólna dla wszystkich sesji i kolejnych dni — w każdej sesji odhaczasz ją osobno. Wcześniejsze dni
        zachowują swoje zasady.
      </p>
      <div className="pact">
        <button
          type="button"
          className="btn sm"
          onClick={() =>
            setDraft(
              PREP_RULES.map((r) => ({
                key: r.key,
                title: r.title,
                hint: r.hint,
              })),
            )
          }
          title="Przywróć 5 domyślnych zasad"
        >
          <RotateCcw className="ico" style={{ width: 14, height: 14 }} />
          Domyślne
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn sm" onClick={onCancel}>
          Anuluj
        </button>
        <button type="button" className="btn sm pri" disabled={!clean} onClick={() => onSave(clean)}>
          <CheckIcon className="ico" style={{ width: 14, height: 14 }} />
          Zapisz zasady
        </button>
      </div>
    </div>
  );
}

export default function StepPlan({ doc, patch, pairs, onPairsChange, onPrepRulesChange, sessions, nowMin, isToday, promise, missing, locked, onGoTrade }) {
  const mood = moodLevel(doc);
  const [newPair, setNewPair] = useState("");
  const [editPairs, setEditPairs] = useState(false);
  const [pickedSession, setPickedSession] = useState(null);
  const [editRules, setEditRules] = useState(false);
  const rules = prepRulesOf(doc);

  // Sesja, której plan edytujesz: wybrana zakładka, a domyślnie trwająca / najbliższa (dziś) albo pierwsza.
  const ids = selectedSessionIds(doc);
  const multi = ids.length > 1;
  const sid = ids.includes(pickedSession) ? pickedSession : (isToday ? currentOrNextSession(sessions, ids, nowMin)?.id : null) || ids[0] || null;
  const sessionInfo = (id) => sessions.find((x) => x.id === id);
  const sname = sid ? sessionInfo(sid)?.name || "" : "";
  const splan = sessionPlanOf(doc, sid);
  const prep = rules.map((rule) => ({
    ...rule,
    ok: !!splan.prep[rule.key],
    auto: false,
  }));
  const prepDone = prep.filter((c) => c.ok).length;
  const copyFrom = multi && !sessionHasBias(doc, sid) ? ids.find((id) => id !== sid && sessionHasBias(doc, id)) : null;

  const setParam = (key, value) =>
    patch((p) => ({
      ...p,
      parameters: { ...(p.parameters || {}), [key]: value },
    }));
  const setBias = (pair, partial) => patch((p) => setSessionBias(p, sid, pair, partial));
  const sessionTag = multi && sname ? <span className="sptag">· {sname}</span> : null;

  const addPair = () => {
    const sym = newPair
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9.]/g, "")
      .slice(0, 12);
    if (!sym || pairs.includes(sym)) return;
    onPairsChange([...pairs, sym]);
    setNewPair("");
  };

  return (
    <section className="dz-col" aria-label="Plan">
      <PromiseCard
        promise={promise}
        acknowledged={!!doc?.promise?.acknowledged}
        onAck={(value) =>
          patch((p) => ({
            ...p,
            promise: { ...(p.promise || {}), acknowledged: value },
          }))
        }
      />
      <div className="two">
        <div className="card">
          <div className="ch">
            <h2>Jak się dziś czujesz?</h2>
            <span className="h">Przy „Źle” plan obniża limit transakcji do 1</span>
          </div>
          <div className="mood" role="radiogroup" aria-label="Nastrój">
            {MOODS.map((m) => (
              <button
                key={m.level}
                type="button"
                role="radio"
                aria-checked={mood === m.level}
                className={mood === m.level ? "on" : ""}
                style={{ "--mc": m.color }}
                onClick={() =>
                  patch((p) => ({
                    ...p,
                    mood_v2: { ...(p.mood_v2 || {}), level: m.level },
                  }))
                }
              >
                <MoodFace level={m.level} />
                {m.label}
              </button>
            ))}
          </div>
          <input
            className="inp moodnote"
            placeholder="Co wpływa na Twój nastrój? np. mało snu, długa trasa"
            value={doc?.mood_v2?.note || ""}
            onChange={(e) =>
              patch((p) => ({
                ...p,
                mood_v2: { ...(p.mood_v2 || {}), note: e.target.value },
              }))
            }
          />
        </div>
        <div className="card">
          <div className="ch">
            <h2>Limity na dziś</h2>
            <span className="h">Sprawdzane automatycznie</span>
          </div>
          <div className="rules">
            <LimitRule
              label="Max transakcji"
              value={baseTradeLimit(doc)}
              display={(v) => (
                <>
                  {v}
                  {isLimitLowered(doc) ? (
                    <span className="tag soon" style={{ marginLeft: 6, fontSize: 9.5 }}>
                      obniżony do 1
                    </span>
                  ) : null}
                </>
              )}
              onStep={(d) => setParam("trade_limit", clamp(baseTradeLimit(doc) + d * LIMIT_BOUNDS.trade_limit.step, LIMIT_BOUNDS.trade_limit))}
            />
            <LimitRule
              label="Ryzyko / trade"
              value={riskPercent(doc)}
              display={(v) => `${v.toFixed(2)}%`}
              onStep={(d) => setParam("max_risk_percent", clamp(riskPercent(doc) + d * LIMIT_BOUNDS.max_risk_percent.step, LIMIT_BOUNDS.max_risk_percent))}
            />
            <LimitRule
              label="Stop dzienny"
              value={dailyStopPercent(doc)}
              display={(v) => `−${v.toFixed(1)}%`}
              onStep={(d) =>
                patch((p) => ({
                  ...p,
                  limits: {
                    ...(p.limits || {}),
                    daily_stop_percent: clamp(dailyStopPercent(p) + d * LIMIT_BOUNDS.daily_stop_percent.step, LIMIT_BOUNDS.daily_stop_percent),
                  },
                }))
              }
            />
          </div>
        </div>
      </div>

      <SessionPicker doc={doc} patch={patch} sessions={sessions} nowMin={nowMin} isToday={isToday} />

      {multi ? (
        <div className="splan" role="tablist" aria-label="Plan dla sesji">
          <span className="lab">Plan dla sesji</span>
          <div className="splist">
            {ids.map((id) => {
              const info = sessionInfo(id);
              const ready = sessionHasBias(doc, id) && sessionPrepDone(doc, id) === rules.length;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={sid === id}
                  className={`chip${sid === id ? " sel" : ""}`}
                  onClick={() => setPickedSession(id)}
                  title={ready ? "Plan sesji gotowy" : "Plan sesji niepełny"}
                >
                  <i style={{ background: info?.color }} />
                  {info?.name || id}
                  {ready ? <CheckIcon className="ico" style={{ width: 13, height: 13, color: "var(--win)" }} /> : null}
                </button>
              );
            })}
          </div>
          <span className="h">Bias, poziomy, zasady i plan ustalasz osobno dla każdej sesji.</span>
        </div>
      ) : null}

      <div className="card">
        <div className="ch">
          <h2>Bias i poziomy {sessionTag}</h2>
          <span className="h">
            {copyFrom ? (
              <>
                <button type="button" className="todaybtn ibtn" onClick={() => patch((p) => copySessionBias(p, copyFrom, sid))} title="Skopiuj bias i poziomy, potem popraw pod tę sesję">
                  <Copy className="ico" style={{ width: 12, height: 12 }} />
                  kopiuj z: {sessionInfo(copyFrom)?.name}
                </button>{" "}
                ·{" "}
              </>
            ) : null}
            Kierunek z H4/D1, poziomy do obserwacji ·{" "}
            <button type="button" className="todaybtn" onClick={() => setEditPairs((v) => !v)}>
              {editPairs ? "gotowe" : "zmień pary"}
            </button>
          </span>
        </div>
        <div className="bias">
          {pairs.map((pair) => {
            const b = splan.bias_levels[pair] || {};
            return (
              <div className="brow" key={pair}>
                <span className="sym" style={{ display: "flex", alignItems: "center", gap: 2 }}>
                  {editPairs ? (
                    <button type="button" className="xbtn" aria-label={`Usuń ${pair}`} onClick={() => onPairsChange(pairs.filter((x) => x !== pair))}>
                      <X className="ico" style={{ width: 13, height: 13 }} />
                    </button>
                  ) : null}
                  {pair}
                </span>
                <div className="seg" role="group" aria-label={`Bias ${pair}`}>
                  {[
                    ["long", "L", "Long"],
                    ["short", "S", "Short"],
                    ["neutral", "N", "Neutral"],
                  ].map(([key, cls, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={b.bias === key}
                      className={`${cls}${b.bias === key ? " on" : ""}`}
                      onClick={() => setBias(pair, { bias: b.bias === key ? null : key })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input className="inp" value={b.levels || ""} placeholder="Poziomy, np. PDH, Asia high" onChange={(e) => setBias(pair, { levels: e.target.value })} aria-label={`Poziomy ${pair}`} />
              </div>
            );
          })}
        </div>
        {editPairs ? (
          <div className="pairedit">
            <input className="inp" placeholder="np. USDJPY" value={newPair} onChange={(e) => setNewPair(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPair()} aria-label="Nowa para" />
            <button type="button" className="btn sm" onClick={addPair}>
              <Plus className="ico" />
              Dodaj parę
            </button>
            <span className="h" style={{ fontSize: 12, color: "var(--mute)" }}>
              Lista par zapisuje się w ustawieniach konta.
            </span>
          </div>
        ) : null}
      </div>

      <NewsEditor news={Array.isArray(doc?.news_manual) ? doc.news_manual : []} onChange={(list) => patch((p) => ({ ...p, news_manual: list }))} />

      <div className="two">
        <div className="card">
          <div className="ch">
            <h2>Zasady: przygotowanie {sessionTag}</h2>
            <span className="h">
              {onPrepRulesChange && !editRules ? (
                <>
                  <button type="button" className="todaybtn ibtn" onClick={() => setEditRules(true)} title="Dodaj, zmień lub usuń zasady">
                    <Pencil className="ico" style={{ width: 12, height: 12 }} />
                    edytuj
                  </button>{" "}
                  ·{" "}
                </>
              ) : null}
              <span className="mono">
                {prepDone} / {rules.length}
              </span>
            </span>
          </div>
          {editRules ? (
            <PrepRulesEditor
              rules={rules}
              onCancel={() => setEditRules(false)}
              onSave={(list) => {
                onPrepRulesChange(list);
                setEditRules(false);
              }}
            />
          ) : (
            <>
              <div className="chkbar">
                <i
                  style={{
                    width: `${rules.length ? (prepDone / rules.length) * 100 : 0}%`,
                  }}
                />
              </div>
              {onPrepRulesChange ? (
                <SortableList
                  className="chk"
                  items={prep}
                  keyOf={(item) => item.key}
                  label="zasada"
                  onMove={(from, to) =>
                    onPrepRulesChange(
                      moveItem(rules, from, to).map(({ key, title, hint }) => ({
                        key,
                        title,
                        hint,
                      })),
                      { silent: true },
                    )
                  }
                  renderItem={(item) => <Check item={item} onToggle={() => patch((p) => toggleSessionPrep(p, sid, item.key))} />}
                />
              ) : (
                <div className="chk">
                  {prep.map((item) => (
                    <Check key={item.key} item={item} onToggle={() => patch((p) => toggleSessionPrep(p, sid, item.key))} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        <div className="card">
          <div className="ch">
            <h2>Plan w jednym zdaniu {sessionTag}</h2>
            <span className="h">Co musi się stać, żebyś wszedł?</span>
          </div>
          <textarea
            className="inp"
            value={splan.plan_sentence}
            placeholder="np. Czekam na sweep Asia low na EURUSD, potem MSS na M5 i wejście z FVG. Bez wejścia przed 08:00."
            onChange={(e) => patch((p) => setSessionSentence(p, sid, e.target.value))}
            aria-label="Plan w jednym zdaniu"
          />
        </div>
      </div>

      <div className="actions">
        <span className="why">{missing.length ? `Brakuje: ${missing.join(", ")}` : "Wszystko gotowe."}</span>
        <button type="button" className="btn pri" disabled={missing.length > 0 || locked} onClick={onGoTrade}>
          <CheckIcon className="ico" />
          Plan gotowy, zaczynam handel
        </button>
      </div>
    </section>
  );
}
