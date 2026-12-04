import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/components/LanguageProvider";
import { getTrades, getTradingAccounts } from "@/lib/localStorage";
import { HEADER_ACCOUNT_STORAGE_KEY } from "@/lib/dayPlanStorage";
import { accountGuard, lossWordKey, tradeRiskCheck } from "@/lib/propRules";
import { getTradeTimeSource } from "@/lib/userSettings";

/**
 * Podpowiedź pod kalkulatorem pozycji: ryzyko jako % konta wybranego w górnym pasku i czy strata tej
 * transakcji zmieści się w limicie dziennym i całkowitym (strażnik konta prop). Tylko odczyt;
 * formuły kalkulatora bez zmian.
 */
export default function DailyLimitHint({ riskAmount }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [accountId, setAccountId] = useState("");
  useEffect(() => {
    if (!user?.id) return undefined;
    const sync = () => setAccountId(localStorage.getItem(HEADER_ACCOUNT_STORAGE_KEY(user.id)) || "");
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [user?.id]);
  const { data: accounts = [] } = useQuery({ queryKey: ["accounts", user?.id], queryFn: () => getTradingAccounts(user.id), enabled: !!user?.id });
  const { data: trades = [] } = useQuery({ queryKey: ["trades", user?.id], queryFn: () => getTrades(user.id), enabled: !!user?.id });

  const account = accounts.find((acc) => String(acc.id) === String(accountId));
  if (!account) return <p className="text-[12px] text-ds-text3">{t("hintNoAccount")}</p>;
  const risk = Number(riskAmount);
  const guard = accountGuard(account, trades, { oneR: risk, sourceZone: getTradeTimeSource() });
  const check = tradeRiskCheck(guard, risk);
  const name = account.name || account.account_number || "";
  if (!check) return <p className="text-[12px] text-ds-text3">{t("hintNoLimits").replace("{name}", name)}</p>;

  const cur = account.currency ? ` ${account.currency}` : "";
  const base = Number(account.initial_balance) > 0 ? Number(account.initial_balance) : Number(account.current_balance) || 0;
  const pct = base > 0 ? Math.round((risk / base) * 10000) / 100 : null;
  const limitName = check.breach === "total" ? t("guardLimitTotalNom") : t("guardLimitDailyNom");
  const tone = check.breach ? "stop" : check.lossesAfter <= 2 ? "warn" : "ok";
  const color = tone === "stop" ? "#f2646a" : tone === "warn" ? "#e3b341" : undefined;
  const message = check.breach
    ? t("hintBreach").replace("{limit}", limitName)
    : t("hintAfter")
      .replace("{n}", String(check.lossesAfter))
      .replace("{losses}", t(lossWordKey(check.lossesAfter)))
      .replace("{left}", `${check.leftAfter.toFixed(2)}${cur}`);

  return (
    <p
      className="rounded-[10px] border px-3 py-2 text-[12.5px] text-ds-text2"
      style={color ? { color, borderColor: `color-mix(in srgb, ${color} 40%, transparent)` } : { borderColor: "var(--ds-line)" }}
      role="status"
    >
      {t("hintRisk").replace("{pct}", pct == null ? "—" : String(pct)).replace("{name}", name)} <b>{message}</b>
      <span className="text-ds-text3"> {t("hintEstimate")}</span>
    </p>
  );
}
