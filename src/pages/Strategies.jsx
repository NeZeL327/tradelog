import { useState } from "react";
import { useAuth } from '@/lib/AuthContext';
import { getStrategies, createStrategy, updateStrategy, deleteStrategy, getTrades, getTradingAccounts } from '@/lib/localStorage';
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Edit, Brain, TrendingUp, Target, Award, X, Eye, Star, Trash2, CheckCircle2, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { createPageUrl } from "@/utils";
import { useLanguage } from "@/components/LanguageProvider";
import { cn, getActiveAccountIds, getTradeRealizedPL, isClosedTrade } from "@/lib/utils";
import QuoteLine from "@/components/QuoteLine";
import { PageHeader } from "@/components/common/PageShell";
import KpiStrip from "@/components/common/KpiStrip";
import SectionCard from "@/components/common/SectionCard";
import EmptyState from "@/components/common/EmptyState";
import { usePnlDisplay } from "@/hooks/use-pnl-display";
import { balanceForTrades } from "@/lib/pnlDisplay";
import { getTradeEntryMinutes } from "@/lib/userSettings";
import { rulesFromText, sortRows, strategyComparison } from "@/lib/strategyStats";

export default function Strategies() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const pnl = usePnlDisplay();
  const [sort, setSort] = useState({ key: "netPL", dir: "desc" });
  const [showForm, setShowForm] = useState(false);
  const [editingStrategy, setEditingStrategy] = useState(null);
  const queryClient = useQueryClient();

  const { data: strategies = [] } = useQuery({
    queryKey: ['strategies', user?.id],
    queryFn: () => getStrategies(user?.id),
    enabled: !!user?.id,
  });

  const { data: trades = [] } = useQuery({
    queryKey: ['trades', user?.id],
    queryFn: () => getTrades(user?.id),
    enabled: !!user?.id,
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts', user?.id],
    queryFn: () => getTradingAccounts(user?.id),
    enabled: !!user?.id,
  });

  const activeAccountIds = getActiveAccountIds(accounts);

  const createMutation = useMutation({
    mutationFn: (data) => createStrategy(user?.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
      setShowForm(false);
      setEditingStrategy(null);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => updateStrategy(user?.id, id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
      setShowForm(false);
      setEditingStrategy(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteStrategy(user?.id, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
    },
  });

  const handleDeleteStrategy = (strategy) => {
    if (window.confirm(t('confirmDeleteStrategy').replace('{name}', strategy.name))) {
      deleteMutation.mutate(strategy.id);
    }
  };

  // Strategy comparison data
  const strategyStats = strategies.map(strategy => {
    const strategyTrades = trades.filter(
      (t) => t.strategy_id === strategy.id && isClosedTrade(t) && activeAccountIds.has(String(t.account_id))
    );
    const wins = strategyTrades.filter(t => t.outcome === "Win").length;
    const losses = strategyTrades.filter(t => t.outcome === "Loss").length;
    const decided = wins + losses;
    const totalPL = strategyTrades.reduce((sum, t) => sum + (getTradeRealizedPL(t) ?? 0), 0);
    const avgPL = strategyTrades.length > 0 ? totalPL / strategyTrades.length : 0;
    const winRate = decided > 0 ? (wins / decided) * 100 : 0;

    return {
      ...strategy,
      trades: strategyTrades.length,
      wins,
      winRate: winRate.toFixed(1),
      totalPL: totalPL.toFixed(2),
      avgPL: avgPL.toFixed(2)
    };
  });

  // Playbook: tabela porównania z tych samych transakcji co karty (zamknięte, aktywne konta).
  const closedActiveTrades = trades.filter((t) => isClosedTrade(t) && activeAccountIds.has(String(t.account_id)));
  const comparisonRows = sortRows(strategyComparison(strategies, closedActiveTrades, getTradeEntryMinutes), sort.key, sort.dir);
  const tradesOf = (id) => closedActiveTrades.filter((trade) => String(trade.strategy_id) === String(id));
  const money = (value, list) => (value == null ? "—" : pnl.formatAmount(value, balanceForTrades(list, accounts)));
  const withTrades = comparisonRows.filter((row) => row.trades > 0);
  const best = withTrades.reduce((top, row) => (top == null || row.netPL > top.netPL ? row : top), null);
  const unassigned = closedActiveTrades.filter((trade) => !strategies.some((st) => String(st.id) === String(trade.strategy_id))).length;
  const kpiItems = [
    { key: "count", label: t('stKpiStrategies'), value: `${strategies.filter((st) => st.status === 'Aktywna').length} / ${strategies.length}`, hint: t('stKpiActiveTotal') },
    { key: "trades", label: t('stKpiWithStrategy'), value: String(closedActiveTrades.length - unassigned) },
    { key: "unassigned", label: t('stKpiUnassigned'), value: String(unassigned), tone: unassigned > 0 ? "warn" : undefined },
    {
      key: "best",
      label: t('stKpiBest'),
      value: best ? best.name : null,
      hint: best ? money(best.netPL, tradesOf(best.id)) : undefined,
    },
  ];
  const toggleSort = (key) => setSort((prev) => ({ key, dir: prev.key === key && prev.dir === "desc" ? "asc" : "desc" }));
  const columns = [
    { key: "name", label: t('stColStrategy'), align: "left" },
    { key: "netPL", label: t('stColNet') },
    { key: "winRate", label: t('winRate') },
    { key: "expectancy", label: t('expectancy') },
    { key: "profitFactor", label: t('profitFactor') },
    { key: "trades", label: t('trades') },
    { key: "bestHour", label: t('stColBestHour') },
  ];
  const openForm = () => {
    setEditingStrategy(null);
    setShowForm(true);
  };

  return (
    <div className="w-full min-h-0 space-y-3 dashboard-surface">
      <div className="max-w-none mx-0 space-y-3">
        <PageHeader
          title={t('tradingStrategies')}
          subtitle={t('manageAnalyzeStrategies')}
          actions={(
            <>
              <QuoteLine className="hidden lg:flex shrink-0" />
              <Button
                onClick={() => {
                  setEditingStrategy(null);
                  setShowForm(!showForm);
                }}
                className="cyber-primary-btn w-full sm:w-auto"
              >
                <Plus className="w-5 h-5 mr-2" />
                {t('addStrategy')}
              </Button>
            </>
          )}
        />
        {strategies.length > 0 ? <KpiStrip items={kpiItems} columns="grid-cols-2 lg:grid-cols-4" /> : null}

        <AnimatePresence>
          {showForm && (
            <StrategyForm
              strategy={editingStrategy}
              onSubmit={(data) => {
                if (editingStrategy) {
                  updateMutation.mutate({ id: editingStrategy.id, data });
                } else {
                  createMutation.mutate(data);
                }
              }}
              onCancel={() => {
                setShowForm(false);
                setEditingStrategy(null);
              }}
            />
          )}
        </AnimatePresence>

        {/* Tabela porównania strategii (sortowanie po kolumnach) */}
        {withTrades.length > 0 ? (
          <SectionCard title={t('strategiesComparison')} description={t('stCompareDesc')} bodyClassName="p-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-[13px]">
              <thead>
                <tr className="border-b border-ds-line text-ds-text3">
                  {columns.map((col) => {
                    const active = sort.key === col.key;
                    const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                        className={cn("py-2 font-medium", col.align === "left" ? "text-left" : "text-right")}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={cn("inline-flex items-center gap-1 rounded-md px-1 hover:text-ds-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ds-focus)]", active && "text-ds-text")}
                        >
                          {col.label}
                          <Icon className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="motion-rows">
                {comparisonRows.map((row) => {
                  const list = tradesOf(row.id);
                  return (
                    <tr key={row.id} className="border-b border-ds-line last:border-0">
                      <td className="py-2.5 text-left">
                        <a
                          href={`${createPageUrl("StrategyDetails")}?id=${row.id}`}
                          className="inline-flex items-center gap-2 font-medium text-ds-text hover:underline"
                        >
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.color || "var(--ds-text3)" }} aria-hidden="true" />
                          {row.name}
                        </a>
                      </td>
                      <td className={cn("py-2.5 text-right tabular-nums", row.netPL > 0 ? "text-ds-pos" : row.netPL < 0 ? "text-ds-neg" : "text-ds-text2")}>
                        {row.trades ? money(row.netPL, list) : "—"}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-ds-text2">{row.winRate == null ? "—" : `${row.winRate}%`}</td>
                      <td className={cn("py-2.5 text-right tabular-nums", row.expectancy > 0 ? "text-ds-pos" : row.expectancy < 0 ? "text-ds-neg" : "text-ds-text2")}>
                        {money(row.expectancy, list)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-ds-text2">
                        {row.profitFactor != null ? row.profitFactor.toFixed(2) : row.grossProfit > 0 ? "∞" : "—"}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-ds-text2">{row.trades}</td>
                      <td className="py-2.5 text-right tabular-nums text-ds-text2">
                        {row.bestHour ? `${String(row.bestHour.hour).padStart(2, "0")}:00` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SectionCard>
        ) : null}

        {/* Strategy Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {strategies.map((strategy, index) => {
            const stats = strategyStats.find(s => s.id === strategy.id);
            return (
              <motion.div
                key={strategy.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: index * 0.05 }}
              >
                <StrategyCard
                  strategy={strategy}
                  stats={stats}
                  onEdit={() => {
                    setEditingStrategy(strategy);
                    setShowForm(true);
                  }}
                  onDelete={() => handleDeleteStrategy(strategy)}
                />
              </motion.div>
            );
          })}
        </div>

        {strategies.length === 0 && !showForm && (
          <EmptyState
            icon={Brain}
            title={t('noStrategiesYet')}
            description={t('stEmptyDesc')}
            actionLabel={t('stAddFirst')}
            onAction={openForm}
          />
        )}
      </div>
    </div>
  );
}

function StrategyForm({ strategy, onSubmit, onCancel }) {
  const [formData, setFormData] = useState(strategy || {
    name: "",
    description: "",
    rules: "",
    target_rr: "",
    timeframes: [],
    instruments: [],
    category: "Trend Following",
    status: "Aktywna",
    notes: "",
    color: "#64748b",
    setup_description: "",
    entry_indicators: "",
    exit_indicators: "",
    risk_management: {
      max_risk_percent: "",
      position_size_method: "",
      stop_loss_method: "",
      take_profit_method: ""
    },
    performance_rating: 0,
    comments: ""
  });

  const [timeframeInput, setTimeframeInput] = useState("");
  const [instrumentInput, setInstrumentInput] = useState("");

  const addTimeframe = () => {
    if (timeframeInput && !formData.timeframes.includes(timeframeInput)) {
      setFormData({ ...formData, timeframes: [...formData.timeframes, timeframeInput] });
      setTimeframeInput("");
    }
  };

  const addInstrument = () => {
    if (instrumentInput && !formData.instruments.includes(instrumentInput)) {
      setFormData({ ...formData, instruments: [...formData.instruments, instrumentInput.toUpperCase()] });
      setInstrumentInput("");
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
    >
      <Card>
        <CardHeader>
          <CardTitle>{strategy ? "Edytuj strategię" : "Nowa strategia"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); onSubmit(formData); }} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Nazwa strategii *</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  placeholder="np. Breakout H4"
                />
              </div>

              <div>
                <Label>Kategoria *</Label>
                <Select value={formData.category} onValueChange={(value) => setFormData({ ...formData, category: value })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Trend Following">Trend Following</SelectItem>
                    <SelectItem value="Mean Reversion">Mean Reversion</SelectItem>
                    <SelectItem value="Breakout">Breakout</SelectItem>
                    <SelectItem value="Scalping">Scalping</SelectItem>
                    <SelectItem value="Swing">Swing</SelectItem>
                    <SelectItem value="Day Trading">Day Trading</SelectItem>
                    <SelectItem value="Position Trading">Position Trading</SelectItem>
                    <SelectItem value="News Trading">News Trading</SelectItem>
                    <SelectItem value="Arbitrage">Arbitrage</SelectItem>
                    <SelectItem value="Inne">Inne</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Docelowy R:R</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={formData.target_rr}
                  onChange={(e) => setFormData({ ...formData, target_rr: e.target.value })}
                  placeholder="np. 2.5"
                />
              </div>

              <div>
                <Label>Status</Label>
                <Select value={formData.status} onValueChange={(value) => setFormData({ ...formData, status: value })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Aktywna">Aktywna</SelectItem>
                    <SelectItem value="Testowa">Testowa</SelectItem>
                    <SelectItem value="Archiwalna">Archiwalna</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Kolor</Label>
                <Input
                  type="color"
                  value={formData.color}
                  onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                />
              </div>
            </div>

            <div>
              <Label>Opis strategii</Label>
              <Textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Opisz główną ideę strategii..."
                rows={3}
              />
            </div>

            <div>
              <Label>Zasady wejścia i wyjścia</Label>
              <Textarea
                value={formData.rules}
                onChange={(e) => setFormData({ ...formData, rules: e.target.value })}
                placeholder="Szczegółowe zasady kiedy wchodzić i wychodzić z pozycji..."
                rows={4}
              />
            </div>

            <div>
              <Label>Timeframe'y</Label>
              <div className="flex gap-2 mb-2">
                <Input
                  value={timeframeInput}
                  onChange={(e) => setTimeframeInput(e.target.value)}
                  placeholder="np. H4"
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addTimeframe())}
                />
                <Button type="button" onClick={addTimeframe} variant="outline">Dodaj</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {formData.timeframes.map((tf, idx) => (
                  <Badge key={idx} className="bg-ds-s2 text-foreground">
                    {tf}
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, timeframes: formData.timeframes.filter((_, i) => i !== idx) })}
                      className="ml-2"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <Label>Instrumenty/Pary</Label>
              <div className="flex gap-2 mb-2">
                <Input
                  value={instrumentInput}
                  onChange={(e) => setInstrumentInput(e.target.value)}
                  placeholder="np. EURUSD"
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addInstrument())}
                />
                <Button type="button" onClick={addInstrument} variant="outline">Dodaj</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {formData.instruments.map((inst, idx) => (
                  <Badge key={idx} className="bg-ds-s2 text-foreground">
                    {inst}
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, instruments: formData.instruments.filter((_, i) => i !== idx) })}
                      className="ml-2"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <Label>Setup handlowy</Label>
              <Textarea
                value={formData.setup_description}
                onChange={(e) => setFormData({ ...formData, setup_description: e.target.value })}
                placeholder="Szczegółowy opis setupu handlowego..."
                rows={3}
              />
            </div>

            <div>
              <Label>Wskaźniki wejścia</Label>
              <Textarea
                value={formData.entry_indicators}
                onChange={(e) => setFormData({ ...formData, entry_indicators: e.target.value })}
                placeholder="Jakie wskaźniki sygnalizują wejście..."
                rows={3}
              />
            </div>

            <div>
              <Label>Wskaźniki wyjścia</Label>
              <Textarea
                value={formData.exit_indicators}
                onChange={(e) => setFormData({ ...formData, exit_indicators: e.target.value })}
                placeholder="Jakie wskaźniki sygnalizują wyjście..."
                rows={3}
              />
            </div>

            <div className="border-t pt-4 mt-4">
              <h3 className="font-semibold text-foreground mb-4">Zarządzanie ryzykiem</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Max ryzyko na transakcję (%)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    value={formData.risk_management.max_risk_percent}
                    onChange={(e) => setFormData({
                      ...formData,
                      risk_management: { ...formData.risk_management, max_risk_percent: e.target.value }
                    })}
                    placeholder="np. 2.0"
                  />
                </div>

                <div>
                  <Label>Metoda rozmiaru pozycji</Label>
                  <Input
                    value={formData.risk_management.position_size_method}
                    onChange={(e) => setFormData({
                      ...formData,
                      risk_management: { ...formData.risk_management, position_size_method: e.target.value }
                    })}
                    placeholder="np. Fixed 0.1 lot"
                  />
                </div>

                <div>
                  <Label>Metoda Stop Loss</Label>
                  <Input
                    value={formData.risk_management.stop_loss_method}
                    onChange={(e) => setFormData({
                      ...formData,
                      risk_management: { ...formData.risk_management, stop_loss_method: e.target.value }
                    })}
                    placeholder="np. Poprzedni high/low"
                  />
                </div>

                <div>
                  <Label>Metoda Take Profit</Label>
                  <Input
                    value={formData.risk_management.take_profit_method}
                    onChange={(e) => setFormData({
                      ...formData,
                      risk_management: { ...formData.risk_management, take_profit_method: e.target.value }
                    })}
                    placeholder="np. 1:2 risk reward"
                  />
                </div>
              </div>
            </div>

            <div className="border-t pt-4 mt-4">
              <h3 className="font-semibold text-foreground mb-4">Ocena i komentarze</h3>
              <div className="space-y-4">
                <div>
                  <Label>Ocena strategii (0-5 gwiazdek)</Label>
                  <div className="flex gap-2 mt-2">
                    {[1, 2, 3, 4, 5].map((rating) => (
                      <button
                        key={rating}
                        type="button"
                        onClick={() => setFormData({ ...formData, performance_rating: rating })}
                        className="focus:outline-none"
                      >
                        <Star
                          className="w-6 h-6"
                          fill={rating <= (formData.performance_rating || 0) ? "var(--ds-warn)" : "none"}
                          color={rating <= (formData.performance_rating || 0) ? "var(--ds-warn)" : "var(--ds-line)"}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label>Opinia o strategii</Label>
                  <Textarea
                    value={formData.comments}
                    onChange={(e) => setFormData({ ...formData, comments: e.target.value })}
                    placeholder="Twoja opinia na temat działania tej strategii..."
                    rows={3}
                  />
                </div>
              </div>
            </div>

            <div>
              <Label>Dodatkowe notatki</Label>
              <Textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Dodatkowe uwagi, ulepszenia, itp..."
                rows={3}
              />
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Button type="button" variant="outline" onClick={onCancel}>
                Anuluj
              </Button>
              <Button type="submit" className="cyber-primary-btn">
                {strategy ? "Zapisz" : "Dodaj strategię"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
}

function StrategyCard({ strategy, stats, onEdit, onDelete }) {
  const accent = strategy.color || "var(--ds-text3)";
  const statusStyles = {
    Aktywna: "bg-[color:color-mix(in_srgb,var(--ds-pos)_12%,transparent)] text-ds-pos border-[color:color-mix(in_srgb,var(--ds-pos)_25%,transparent)]",
    Testowa: "bg-[color:color-mix(in_srgb,var(--ds-warn)_12%,transparent)] text-ds-warn border-[color:color-mix(in_srgb,var(--ds-warn)_25%,transparent)]",
    Archiwalna: "bg-ds-s2 text-muted-foreground border-ds-line",
  };

  return (
    <Card
      className={cn(
        "relative h-full overflow-hidden rounded-ds-lg border border-ds-line",
        "bg-card",
        "transition-colors duration-200 hover:border-ds-frame",
      )}
    >
      {/* Top accent bar + soft glow */}
      <div
        className="absolute inset-x-0 top-0 z-[1] h-px"
        style={{ background: `linear-gradient(90deg, ${accent}, transparent 70%)` }}
      />

      <CardHeader className="relative z-[2] border-b border-ds-line pb-4 pt-5">
        <div className="flex justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <CardTitle className="text-xl font-bold tracking-tight text-foreground">
                {strategy.name}
              </CardTitle>
              <Badge
                variant="outline"
                className={cn("shrink-0 border font-medium", statusStyles[strategy.status] || statusStyles.Archiwalna)}
              >
                {strategy.status}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-ds-s2 px-2 py-0.5 text-xs font-medium text-primary">
                {strategy.category}
              </span>
              {strategy.performance_rating > 0 && (
                <div className="flex gap-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      className="h-3.5 w-3.5"
                      fill={i < strategy.performance_rating ? "var(--ds-warn)" : "none"}
                      color={i < strategy.performance_rating ? "var(--ds-warn)" : "var(--ds-text3)"}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex shrink-0 gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-muted-foreground hover:bg-ds-s3 hover:text-foreground"
              onClick={() => { window.location.href = `${createPageUrl("StrategyDetails")}?id=${strategy.id}`; }}
              title="Szczegóły strategii"
            >
              <Eye className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-muted-foreground hover:bg-ds-s3 hover:text-foreground"
              onClick={onEdit}
              title="Edytuj strategię"
            >
              <Edit className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-muted-foreground hover:bg-[color:color-mix(in_srgb,var(--ds-neg)_10%,transparent)] hover:text-ds-neg dark:hover:text-ds-neg"
              onClick={onDelete}
              title="Usuń strategię"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="relative z-[2] space-y-4 pt-5">
        {stats && stats.trades > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-md border border-ds-line bg-ds-s2 p-3 text-center">
              <Target className="mx-auto mb-1 h-5 w-5 text-muted-foreground" />
              <p className="text-lg font-bold tabular-nums text-foreground">{stats.winRate}%</p>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Win Rate</p>
            </div>
            <div className="rounded-md border border-ds-line bg-ds-s2 p-3 text-center">
              <TrendingUp className="mx-auto mb-1 h-5 w-5 text-ds-pos" />
              <p
                className={cn(
                  "text-lg font-bold tabular-nums",
                  parseFloat(stats.avgPL) >= 0
                    ? "text-ds-pos"
                    : "text-ds-neg"
                )}
              >
                {parseFloat(stats.avgPL) > 0 ? "+" : ""}
                {stats.avgPL}
              </p>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Średni P&amp;L</p>
            </div>
            <div className="rounded-md border border-ds-line bg-ds-s2 p-3 text-center">
              <Award className="mx-auto mb-1 h-5 w-5 text-muted-foreground" />
              <p className="text-lg font-bold tabular-nums text-foreground">{stats.trades}</p>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Transakcje</p>
            </div>
          </div>
        )}

        {stats && stats.trades > 0 && Number(stats.winRate) >= 0 && (
          <div aria-hidden="true" className="h-[4px] w-full overflow-hidden rounded-full bg-ds-s3">
            <span className="block h-full rounded-full motion-bar-grow" style={{ width: `${Math.min(100, Number(stats.winRate))}%`, background: accent }} />
          </div>
        )}

        {stats && stats.trades > 0 && (
          <div
            className={cn(
              "flex items-center justify-between rounded-xl border border-ds-line bg-ds-s2 px-4 py-3",
            )}
          >
            <span className="text-sm font-semibold text-foreground/90">Łączny P&amp;L</span>
            <span
              className={cn(
                "text-2xl font-bold tabular-nums tracking-tight",
                parseFloat(stats.totalPL) >= 0
                  ? "text-ds-pos"
                  : "text-ds-neg"
              )}
            >
              {parseFloat(stats.totalPL) > 0 ? "+" : ""}
              {stats.totalPL}
            </span>
          </div>
        )}

        {strategy.description && (
          <div className="rounded-xl border border-ds-line bg-ds-s2 p-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Opis</p>
            <p className="text-sm leading-relaxed text-foreground/85">{strategy.description}</p>
          </div>
        )}

        {strategy.rules && (
          <div className="rounded-xl border border-ds-line bg-ds-s2 p-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ds-text2">Zasady</p>
            <ul className="space-y-1">
              {rulesFromText(strategy.rules).map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm leading-relaxed text-foreground/90">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ds-text3" aria-hidden="true" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-3">
          {strategy.timeframes && strategy.timeframes.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeframe&apos;y</p>
              <div className="flex flex-wrap gap-1.5">
                {strategy.timeframes.map((tf, idx) => (
                  <Badge key={idx} variant="secondary" className="rounded-md font-normal">
                    {tf}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {strategy.instruments && strategy.instruments.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Instrumenty</p>
              <div className="flex flex-wrap gap-1.5">
                {strategy.instruments.map((inst, idx) => (
                  <Badge key={idx} className="rounded-md border-0 bg-ds-s2 font-normal text-foreground">
                    {inst}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        {strategy.target_rr && (
          <div className="flex items-center justify-between rounded-xl border border-ds-line bg-ds-s2 px-4 py-3">
            <span className="text-sm font-semibold text-ds-warn">Docelowy R:R</span>
            <span className="text-xl font-bold tabular-nums text-ds-warn">1:{strategy.target_rr}</span>
          </div>
        )}

        {strategy.notes && (
          <div className="rounded-xl border border-ds-line bg-ds-s2 p-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Notatki</p>
            <p className="text-sm leading-relaxed text-foreground/85">{strategy.notes}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}