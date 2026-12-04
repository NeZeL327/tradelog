import { useState } from "react";
import { ChevronDown, Plus, Trash } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/components/LanguageProvider";
import {
  COST_TYPES,
  DEFAULT_RESET_TZ,
  PROP_TEXT_KEYS,
  RESET_TIME_ZONES,
  accountGroupId,
  challengeGroupOptions,
  newCostId,
  newGroupId,
} from "@/lib/propAccountFields";

const NONE = "__none";
const NEW = "__new";
const COST_LABEL = { challenge: "costTypeChallenge", reset: "costTypeReset", fee: "costTypeFee", payout: "costTypePayout" };

// Zwijany panel „szkło” w formularzu konta.
function GlassSection({ title, hint, defaultOpen, children }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  return (
    <section className="prop-glass">
      <button type="button" className="prop-glass__head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="prop-glass__title">{title}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open ? (
        <div className="prop-glass__body">
          {hint ? <p className="prop-glass__hint">{hint}</p> : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** Sekcja „Ustawienia prop” (etap/firma/drawdown/reset dnia/grupa). Pola opcjonalne. */
export function PropSettingsSection({ formData, setFormData, accounts, account }) {
  const { t } = useLanguage();
  const set = (key, value) => setFormData((prev) => ({ ...prev, [key]: value }));
  const currentId = account?.id ? String(account.id) : "";
  const groupOptions = challengeGroupOptions(accounts, currentId);
  const ownGroup = formData.challenge_group_id || (account ? accountGroupId(account, accounts) : "");
  const groupValue = ownGroup || NONE;
  const groupKnown = groupValue === NONE || groupOptions.some((option) => option.value === groupValue);
  const hasAny = PROP_TEXT_KEYS.some((key) => String(formData[key] || "").trim());

  return (
    <GlassSection title={t("propSettings")} hint={t("propSettingsHint")} defaultOpen={hasAny}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <Label>{t("propFirm")}</Label>
          <Input value={formData.prop_firm} onChange={(e) => set("prop_firm", e.target.value)} placeholder="np. FundedNext, FTMO" />
        </div>

        <div>
          <Label>{t("propPhase")}</Label>
          <Select value={formData.prop_phase || NONE} onValueChange={(v) => set("prop_phase", v === NONE ? "" : v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("propPhaseNone")}</SelectItem>
              <SelectItem value="phase1">{t("propPhase1")}</SelectItem>
              <SelectItem value="phase2">{t("propPhase2")}</SelectItem>
              <SelectItem value="funded">{t("propPhaseFunded")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>{t("drawdownType")}</Label>
          <Select value={formData.drawdown_type || "static"} onValueChange={(v) => set("drawdown_type", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="static">{t("ddStatic")}</SelectItem>
              <SelectItem value="trailing">{t("ddTrailing")}</SelectItem>
              <SelectItem value="eod_trailing">{t("ddEod")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>{t("dailyLossBase")}</Label>
          <Select value={formData.daily_loss_base || "initial"} onValueChange={(v) => set("daily_loss_base", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="initial">{t("dlbInitial")}</SelectItem>
              <SelectItem value="day_start_balance">{t("dlbDayStart")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>{t("dayResetTime")}</Label>
          <div className="flex gap-2">
            <Input
              type="time"
              value={formData.day_reset_time}
              onChange={(e) => set("day_reset_time", e.target.value)}
              aria-describedby="prop-reset-hint"
            />
            {formData.day_reset_time ? (
              <button type="button" className="prop-link-btn" onClick={() => setFormData((prev) => ({ ...prev, day_reset_time: "", day_reset_tz: "" }))}>
                {t("dayResetClear")}
              </button>
            ) : null}
          </div>
          <p id="prop-reset-hint" className="prop-glass__hint mt-1">{t("dayResetHint")}</p>
        </div>

        <div>
          <Label>{t("dayResetTz")}</Label>
          <Select
            value={formData.day_reset_tz || DEFAULT_RESET_TZ}
            onValueChange={(v) => set("day_reset_tz", v)}
            disabled={!formData.day_reset_time}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {RESET_TIME_ZONES.map((zone) => (
                <SelectItem key={zone} value={zone}>{zone}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-2">
          <Label>{t("challengeGroup")}</Label>
          <Select
            value={groupValue}
            onValueChange={(v) => set("challenge_group_id", v === NONE ? "" : v === NEW ? newGroupId() : v)}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("groupNone")}</SelectItem>
              {!groupKnown ? <SelectItem value={groupValue}>{t("groupNew")}</SelectItem> : null}
              {groupOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.names.length > 1 || option.value === currentId ? `${t("groupExisting")} ${option.names.join(", ")}` : `${t("groupLinkTo")} ${option.names[0]}`}
                </SelectItem>
              ))}
              <SelectItem value={NEW}>{t("groupNew")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </GlassSection>
  );
}

/** Sekcja „Koszty i wypłaty”: lista wpisów { type, amount, currency, date, note }. */
export function PropCostsSection({ formData, setFormData }) {
  const { t } = useLanguage();
  const costs = Array.isArray(formData.prop_costs) ? formData.prop_costs : [];
  const update = (id, patch) =>
    setFormData((prev) => ({ ...prev, prop_costs: prev.prop_costs.map((cost) => (cost.id === id ? { ...cost, ...patch } : cost)) }));
  const remove = (id) => setFormData((prev) => ({ ...prev, prop_costs: prev.prop_costs.filter((cost) => cost.id !== id) }));
  const add = () =>
    setFormData((prev) => ({
      ...prev,
      prop_costs: [
        ...(prev.prop_costs || []),
        { id: newCostId(), type: (prev.prop_costs || []).length ? "reset" : "challenge", amount: "", currency: prev.currency || "USD", date: new Date().toISOString().slice(0, 10), note: "" },
      ],
    }));

  return (
    <GlassSection title={t("costsTitle")} hint={t("costsHint")} defaultOpen={costs.length > 0}>
      {costs.length === 0 ? <p className="prop-glass__hint">{t("costsEmpty")}</p> : null}
      <div className="space-y-3">
        {costs.map((cost) => (
          <div key={cost.id} className="prop-cost-row">
            <Select value={cost.type} onValueChange={(v) => update(cost.id, { type: v })}>
              <SelectTrigger aria-label={t("costsTitle")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {COST_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>{t(COST_LABEL[type])}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={cost.amount}
              onChange={(e) => update(cost.id, { amount: e.target.value })}
              placeholder={t("costAmount")}
              aria-label={t("costAmount")}
              className="prop-num"
            />
            <Select value={cost.currency} onValueChange={(v) => update(cost.id, { currency: v })}>
              <SelectTrigger aria-label={t("costCurrency")}><SelectValue /></SelectTrigger>
              <SelectContent>
                {["USD", "EUR", "PLN", "GBP"].map((cur) => (
                  <SelectItem key={cur} value={cur}>{cur}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input type="date" value={cost.date} onChange={(e) => update(cost.id, { date: e.target.value })} aria-label={t("costDate")} />
            <Input
              value={cost.note}
              onChange={(e) => update(cost.id, { note: e.target.value })}
              placeholder={t("costNote")}
              aria-label={t("costNote")}
              className="prop-cost-row__note"
            />
            <button type="button" className="prop-icon-btn" onClick={() => remove(cost.id)} aria-label={t("costRemove")} title={t("costRemove")}>
              <Trash className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="prop-link-btn mt-3 inline-flex items-center gap-1.5" onClick={add}>
        <Plus className="h-4 w-4" /> {t("costAdd")}
      </button>
    </GlassSection>
  );
}
