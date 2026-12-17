import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  Download,
  Filter,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { BtcCandleChart } from '../components/charts/TradingCharts';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { useTerminal } from '../context/terminalStore';
import type { TradeRecord } from '../types/trading';
import {
  formatBtcQty,
  formatDuration,
  formatIstDateTime,
  formatMoney,
  formatPrice,
} from '../utils/format';

export function TradesPage() {
  const {
    filteredTrades,
    currency,
    usdToInrRate,
    hideBalances,
    candles,
    skeletonPreview,
    selectedTradeForInspector,
    setSelectedTradeForInspector,
  } = useTerminal();

  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | 'long' | 'short'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'win' | 'loss'>('all');
  const [activeTrade, setActiveTrade] = useState<TradeRecord | null>(
    () => selectedTradeForInspector ?? filteredTrades[0] ?? null,
  );

  const visibleTrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filteredTrades.filter((t) => {
      if (sideFilter !== 'all' && t.side !== sideFilter) return false;
      if (outcomeFilter === 'win' && t.netPnlUsd <= 0) return false;
      if (outcomeFilter === 'loss' && t.netPnlUsd >= 0) return false;
      if (!q) return true;
      const inId = t.id.toLowerCase().includes(q);
      const inSymbol = t.symbol.toLowerCase().includes(q);
      const inTags = t.journal?.tags.some((tag) => tag.toLowerCase().includes(q));
      const inNotes = t.journal?.notes.toLowerCase().includes(q);
      return inId || inSymbol || inTags || inNotes;
    });
  }, [filteredTrades, searchQuery, sideFilter, outcomeFilter]);

  const inspectedTrade =
    selectedTradeForInspector ??
    (activeTrade && visibleTrades.some((t) => t.id === activeTrade.id)
      ? activeTrade
      : visibleTrades[0] ?? null);

  const exportCsv = () => {
    const headers = [
      'Trade ID',
      'Symbol',
      'Side',
      'Entry Time (IST)',
      'Exit Time (IST)',
      'Entry Price',
      'Exit Price',
      'Size Contracts',
      'Contract Value',
      'Leverage',
      'Gross PnL (USD)',
      'Fees (USD)',
      'Funding (USD)',
      'Net PnL (USD)',
      'Holding Time',
    ];
    const rows = visibleTrades.map((t) => [
      t.id,
      t.symbol,
      t.side,
      formatIstDateTime(t.entryTime),
      formatIstDateTime(t.exitTime),
      t.entryPrice,
      t.exitPrice,
      t.sizeContracts,
      t.contractValue,
      `${t.leverage}x`,
      t.grossPnlUsd,
      t.feesUsd,
      t.fundingUsd,
      t.netPnlUsd,
      formatDuration(t.holdingDurationSeconds),
    ]);

    const csvContent = [headers, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','),
      )
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'btc-command-center-trades.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (skeletonPreview) {
    return (
      <div className="space-y-4">
        <SkeletonCard rows={2} />
        <SkeletonCard rows={7} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter & Export Bar */}
      <GlassCard accent="cyan">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, symbol, setup tag, or note..."
              className="w-full rounded-xl border border-white/10 bg-slate-950/75 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-400/60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/60 p-1 text-xs">
              <Filter className="mx-1.5 h-3.5 w-3.5 text-slate-400" />
              {(['all', 'long', 'short'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setSideFilter(side)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition ${
                    sideFilter === side
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {side}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/60 p-1 text-xs">
              {(['all', 'win', 'loss'] as const).map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  onClick={() => setOutcomeFilter(outcome)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition ${
                    outcomeFilter === outcome
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {outcome === 'all' ? 'All P&L' : outcome === 'win' ? 'Winners' : 'Losers'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportCsv}
              disabled={visibleTrades.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Main Split: Trade Inspector Chart + Trades Table */}
      {inspectedTrade && (
        <GlassCard accent="violet">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-cyan-300">
                  {inspectedTrade.id}
                </span>
                <span className="font-display text-base font-bold text-white">
                  {inspectedTrade.symbol}
                </span>
                <span
                  className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                    inspectedTrade.side === 'long'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {inspectedTrade.side}{' '}
                  {inspectedTrade.leverage !== null ? `${inspectedTrade.leverage}x` : ''}
                </span>
                <span
                  className={`font-mono-num text-sm font-bold ${
                    inspectedTrade.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {formatMoney(
                    inspectedTrade.netPnlUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                <span>Entry: {formatIstDateTime(inspectedTrade.entryTime)}</span>
                <span>Exit: {formatIstDateTime(inspectedTrade.exitTime)}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDuration(inspectedTrade.holdingDurationSeconds)}
                </span>
              </div>
            </div>

            {selectedTradeForInspector && (
              <button
                type="button"
                onClick={() => setSelectedTradeForInspector(null)}
                className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#050914] p-1 xl:col-span-8">
              <BtcCandleChart
                candles={candles}
                height={270}
                tradeOverlay={{
                  side: inspectedTrade.side,
                  entryTime: inspectedTrade.entryTime,
                  exitTime: inspectedTrade.exitTime,
                  entryPrice: inspectedTrade.entryPrice,
                  exitPrice: inspectedTrade.exitPrice,
                }}
              />
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 p-3.5 text-xs xl:col-span-4">
              <div className="space-y-2">
                <div className="font-semibold tracking-wider text-slate-300 uppercase">
                  Execution Breakdown
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Entry / Exit Price</span>
                  <span className="font-mono-num text-slate-100">
                    {formatPrice(inspectedTrade.entryPrice, 1)} →{' '}
                    {formatPrice(inspectedTrade.exitPrice, 1)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Position Size</span>
                  <span className="font-mono-num text-slate-100">
                    {hideBalances
                      ? '••••'
                      : `${formatBtcQty(inspectedTrade.sizeContracts, inspectedTrade.contractValue)} (${inspectedTrade.sizeContracts} cts)`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Gross P&L</span>
                  <span className="font-mono-num text-slate-100">
                    {formatMoney(
                      inspectedTrade.grossPnlUsd,
                      currency,
                      usdToInrRate,
                      hideBalances,
                      { signed: true },
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Fees Paid</span>
                  <span className="font-mono-num text-rose-300">
                    {formatMoney(
                      -inspectedTrade.feesUsd,
                      currency,
                      usdToInrRate,
                      hideBalances,
                      { signed: true },
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Funding</span>
                  <span className="font-mono-num text-slate-200">
                    {formatMoney(
                      inspectedTrade.fundingUsd,
                      currency,
                      usdToInrRate,
                      hideBalances,
                      { signed: true },
                    )}
                  </span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-2 font-semibold">
                  <span className="text-slate-300">Net P&L</span>
                  <span
                    className={`font-mono-num ${
                      inspectedTrade.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {formatMoney(
                      inspectedTrade.netPnlUsd,
                      currency,
                      usdToInrRate,
                      hideBalances,
                      { signed: true },
                    )}
                  </span>
                </div>
              </div>

              {inspectedTrade.journal && (
                <div className="rounded-lg border border-white/8 bg-white/[0.03] p-2.5">
                  <div className="flex items-center justify-between text-[11px] text-cyan-300">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Sparkles className="h-3 w-3" />
                      Journal Note
                    </span>
                    <span className="font-mono-num">
                      Discipline: {inspectedTrade.journal.disciplineScore}/5
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                    {inspectedTrade.journal.notes || 'No written notes yet.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </GlassCard>
      )}

      {/* Trades List */}
      <GlassCard>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Closed Trades ({visibleTrades.length})
          </div>
          <div className="text-[11px] text-slate-400">
            Click any row to inspect entry & exit on the BTC candle chart
          </div>
        </div>

        {visibleTrades.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/70 py-10 text-center text-sm text-slate-400">
            No trades match your active date range or filters.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] tracking-wider text-slate-400 uppercase">
                    <th className="pb-2.5 font-medium">ID / Exit (IST)</th>
                    <th className="pb-2.5 font-medium">Side / Lev</th>
                    <th className="pb-2.5 font-medium">Entry</th>
                    <th className="pb-2.5 font-medium">Exit</th>
                    <th className="pb-2.5 font-medium">Size</th>
                    <th className="pb-2.5 font-medium">Hold Time</th>
                    <th className="pb-2.5 font-medium">Fees</th>
                    <th className="pb-2.5 font-medium">Funding</th>
                    <th className="pb-2.5 text-right font-medium">Net P&L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {visibleTrades.map((t) => {
                    const selected = inspectedTrade?.id === t.id;
                    return (
                      <tr
                        key={t.id}
                        onClick={() => {
                          setSelectedTradeForInspector(null);
                          setActiveTrade(t);
                        }}
                        className={`cursor-pointer transition ${
                          selected
                            ? 'bg-cyan-500/12'
                            : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <td className="py-3">
                          <div className="flex items-center gap-1.5 font-mono-num font-semibold text-white">
                            <span>{t.id}</span>
                            <ArrowUpRight className="h-3 w-3 text-cyan-400 opacity-70" />
                          </div>
                          <div className="font-mono-num text-[10px] text-slate-400">
                            {formatIstDateTime(t.exitTime)}
                          </div>
                        </td>
                        <td className="py-3">
                          <span
                            className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                              t.side === 'long'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {t.side} {t.leverage !== null ? `${t.leverage}x` : ''}
                          </span>
                        </td>
                        <td className="font-mono-num py-3 text-slate-200">
                          {formatPrice(t.entryPrice, 1)}
                        </td>
                        <td className="font-mono-num py-3 text-slate-200">
                          {formatPrice(t.exitPrice, 1)}
                        </td>
                        <td className="font-mono-num py-3 text-slate-200">
                          {hideBalances
                            ? '••••'
                            : formatBtcQty(t.sizeContracts, t.contractValue)}
                        </td>
                        <td className="font-mono-num py-3 text-slate-300">
                          {formatDuration(t.holdingDurationSeconds)}
                        </td>
                        <td className="font-mono-num py-3 text-rose-300">
                          {formatMoney(-t.feesUsd, currency, usdToInrRate, hideBalances, {
                            signed: true,
                          })}
                        </td>
                        <td className="font-mono-num py-3 text-slate-300">
                          {formatMoney(
                            t.fundingUsd,
                            currency,
                            usdToInrRate,
                            hideBalances,
                            { signed: true },
                          )}
                        </td>
                        <td
                          className={`font-mono-num py-3 text-right font-bold ${
                            t.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {formatMoney(
                            t.netPnlUsd,
                            currency,
                            usdToInrRate,
                            hideBalances,
                            { signed: true },
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {visibleTrades.map((t) => {
                const selected = inspectedTrade?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTradeForInspector(null);
                      setActiveTrade(t);
                    }}
                    className={`w-full rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
                      selected
                        ? 'border-cyan-400/50 bg-cyan-500/12'
                        : 'border-white/8 bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs font-bold text-white">
                          {t.id}
                        </span>
                        <span
                          className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            t.side === 'long'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {t.side} {t.leverage !== null ? `${t.leverage}x` : ''}
                        </span>
                      </div>
                      <span
                        className={`font-mono-num text-sm font-bold ${
                          t.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {formatMoney(t.netPnlUsd, currency, usdToInrRate, hideBalances, {
                          signed: true,
                        })}
                      </span>
                    </div>
                    <div className="font-mono-num mt-2 flex items-center justify-between text-[11px] text-slate-300">
                      <span>
                        {formatPrice(t.entryPrice, 1)} → {formatPrice(t.exitPrice, 1)}
                      </span>
                      <span className="text-slate-400">
                        {formatDuration(t.holdingDurationSeconds)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-white/5 pt-2 text-[10px] text-slate-400">
                      <span className="font-mono-num">
                        Fees:{' '}
                        <span className="text-rose-300">
                          {formatMoney(-t.feesUsd, currency, usdToInrRate, hideBalances, {
                            signed: true,
                          })}
                        </span>
                      </span>
                      <span className="text-cyan-300">Tap for chart →</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </GlassCard>
    </div>
  );
}
