import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Flame,
  Gauge,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { BtcCandleChart, EquityCurveChart } from '../components/charts/TradingCharts';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { DASHBOARD_CARDS_CATALOG } from '../context/dashboardCatalog';
import { useTerminal } from '../context/terminalStore';
import type { DashboardCardId } from '../types/trading';
import {
  computeAnalytics,
  computePeriodNetPnl,
  computeRiskSummary,
} from '../utils/analytics';
import {
  formatBtcQty,
  formatIstDateTime,
  formatMoney,
  formatPercent,
  formatPrice,
} from '../utils/format';

const SPAN_CLASS: Record<string, string> = {
  full: 'md:col-span-12 lg:col-span-12',
  'two-thirds': 'md:col-span-12 lg:col-span-8',
  half: 'md:col-span-6 lg:col-span-6',
  'one-third': 'md:col-span-6 lg:col-span-4',
};

export function CommandCenterPage() {
  const {
    currency,
    usdToInrRate,
    hideBalances,
    walletBalances,
    positions,
    allTrades,
    filteredTrades,
    ticker,
    candles,
    filteredEquityCurve,
    startingCapitalUsd,
    layout,
    moveCard,
    toggleCardVisibility,
    resetLayout,
    skeletonPreview,
    loadingInitial,
    lastUpdatedIso,
    setActivePage,
  } = useTerminal();

  const [editMode, setEditMode] = useState(false);

  const primaryWallet =
    walletBalances.find((w) => w.assetSymbol === ticker?.settlingAsset) ??
    walletBalances.find((w) => w.balance > 0) ??
    walletBalances[0];
  const unrealizedTotalUsd = useMemo(
    () => positions.reduce((sum, p) => sum + p.unrealizedPnl, 0),
    [positions],
  );
  const walletBalanceUsd = primaryWallet?.balance ?? 0;
  const totalAccountEquityUsd = walletBalanceUsd + unrealizedTotalUsd;
  const marginUsedUsd =
    (primaryWallet?.positionMargin ?? 0) + (primaryWallet?.orderMargin ?? 0);
  const availableUsd = primaryWallet?.availableBalance ?? 0;

  const periodPnl = useMemo(() => computePeriodNetPnl(allTrades), [allTrades]);
  const analytics = useMemo(
    () => computeAnalytics(filteredTrades, startingCapitalUsd),
    [filteredTrades, startingCapitalUsd],
  );
  const risk = useMemo(
    () => computeRiskSummary(positions, totalAccountEquityUsd, periodPnl.todayUsd),
    [positions, totalAccountEquityUsd, periodPnl.todayUsd],
  );

  const primaryPosition = positions[0] ?? null;
  const visibleCards = layout.filter((item) => item.visible);
  const hiddenCards = layout.filter((item) => !item.visible);

  const renderCardBody = (id: DashboardCardId) => {
    switch (id) {
      case 'account-value': {
        const marginPct =
          totalAccountEquityUsd > 0
            ? Math.min(100, (marginUsedUsd / totalAccountEquityUsd) * 100)
            : 0;
        return (
          <div className="flex h-full flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-slate-400 uppercase">
                  <Wallet className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Total Account Equity</span>
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-3">
                  <AnimatedNumber
                    value={totalAccountEquityUsd}
                    hideValue={hideBalances}
                    formatter={(v) => formatMoney(v, currency, usdToInrRate, false)}
                    className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
                  />
                  <span
                    className={`font-mono-num inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold ${
                      unrealizedTotalUsd >= 0
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {unrealizedTotalUsd >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    <AnimatedNumber
                      value={unrealizedTotalUsd}
                      hideValue={hideBalances}
                      formatter={(v) =>
                        formatMoney(v, currency, usdToInrRate, false, { signed: true })
                      }
                    />
                    <span className="text-[10px] opacity-80">Unrealized</span>
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-right">
                <div className="text-[10px] tracking-wider text-slate-400 uppercase">
                  Settlement Asset
                </div>
                <div className="font-mono-num mt-0.5 text-sm font-semibold text-cyan-300">
                  {primaryWallet?.assetSymbol ?? 'USD'} (₹{usdToInrRate}/$)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Wallet Balance</div>
                <AnimatedNumber
                  value={walletBalanceUsd}
                  hideValue={hideBalances}
                  formatter={(v) => formatMoney(v, currency, usdToInrRate, false)}
                  className="mt-1 block text-base font-semibold text-slate-100"
                />
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Available Margin</div>
                <AnimatedNumber
                  value={availableUsd}
                  hideValue={hideBalances}
                  formatter={(v) => formatMoney(v, currency, usdToInrRate, false)}
                  className="mt-1 block text-base font-semibold text-emerald-300"
                />
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Margin Locked</span>
                  <span className="font-mono-num text-cyan-300">
                    {marginPct.toFixed(1)}%
                  </span>
                </div>
                <AnimatedNumber
                  value={marginUsedUsd}
                  hideValue={hideBalances}
                  formatter={(v) => formatMoney(v, currency, usdToInrRate, false)}
                  className="mt-1 block text-base font-semibold text-amber-300"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>Margin Utilization</span>
                <span className="font-mono-num text-slate-300">
                  {marginPct.toFixed(2)}% used
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-violet-400 to-amber-400 transition-all duration-500"
                  style={{ width: `${marginPct}%` }}
                />
              </div>
            </div>
          </div>
        );
      }

      case 'net-pnl-periods': {
        const rows = [
          { label: 'Today (IST)', value: periodPnl.todayUsd },
          { label: 'Last 7 Days', value: periodPnl.weekUsd },
          { label: 'This Month', value: periodPnl.monthUsd },
          { label: 'All-Time Net', value: periodPnl.allTimeUsd },
        ];
        return (
          <div className="flex h-full flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-slate-400 uppercase">
                <Activity className="h-3.5 w-3.5 text-violet-400" />
                <span>Net Realized P&L</span>
              </div>
              <span className="text-[10px] text-slate-500">Excl. deposits</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {rows.map((row) => {
                const pos = row.value >= 0;
                return (
                  <div
                    key={row.label}
                    className={`rounded-xl border p-3 ${
                      pos
                        ? 'border-emerald-500/20 bg-emerald-500/[0.05]'
                        : 'border-rose-500/20 bg-rose-500/[0.05]'
                    }`}
                  >
                    <div className="text-[11px] text-slate-400">{row.label}</div>
                    <AnimatedNumber
                      value={row.value}
                      hideValue={hideBalances}
                      formatter={(v) =>
                        formatMoney(v, currency, usdToInrRate, false, { signed: true })
                      }
                      className={`mt-1 block text-base font-bold sm:text-lg ${
                        pos ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2.5 text-[11px] text-slate-400">
              <span>Net = Gross - Fees + Funding</span>
              <button
                type="button"
                onClick={() => setActivePage('trades')}
                className="font-medium text-cyan-300 hover:underline"
              >
                View Trades →
              </button>
            </div>
          </div>
        );
      }

      case 'btc-live-chart': {
        if (!ticker) {
          return (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-700/70 text-xs text-slate-400">
              No live BTC ticker data available yet. Ensure backend is running and synced.
            </div>
          );
        }
        return (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold text-white">
                    {ticker.symbol} Perpetual
                  </span>
                  <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono-num text-[10px] text-cyan-300">
                    15m · IST
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <AnimatedNumber
                    value={ticker.markPrice}
                    formatter={(v) => formatPrice(v, 1)}
                    className="text-2xl font-bold text-white"
                  />
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      ticker.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatPercent(ticker.change24hPct)} (24h)
                  </span>
                </div>
              </div>

              <div className="grid w-full grid-cols-3 gap-2 rounded-xl border border-white/8 bg-slate-950/50 p-2.5 text-left text-[11px] sm:w-auto sm:border-0 sm:bg-transparent sm:p-0 sm:text-right sm:gap-3">
                <div>
                  <div className="text-slate-500">Spot Index</div>
                  <div className="font-mono-num text-slate-200">
                    {formatPrice(ticker.spotPrice, 1)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">24h Range</div>
                  <div className="font-mono-num text-slate-200">
                    ${Math.round(ticker.high24h / 1000)}k / ${Math.round(ticker.low24h / 1000)}k
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Funding</div>
                  <div className="font-mono-num text-cyan-300">
                    {ticker.fundingRatePct >= 0 ? '+' : ''}
                    {ticker.fundingRatePct.toFixed(4)}%
                  </div>
                </div>
              </div>
            </div>

            {candles.length === 0 ? (
              <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-700/70 text-xs text-slate-400">
                No candlestick history loaded yet.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-white/8 bg-[#050914]/90 p-1">
                <BtcCandleChart
                  candles={candles}
                  height={300}
                  livePrice={ticker.lastPrice}
                  positionOverlay={
                    primaryPosition
                      ? {
                          entryPrice: primaryPosition.entryPrice,
                          liquidationPrice: primaryPosition.liquidationPrice,
                          side: primaryPosition.side,
                        }
                      : null
                  }
                />
              </div>
            )}
          </div>
        );
      }

      case 'margin-liquidation': {
        if (!primaryPosition) {
          return (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center text-sm text-slate-400">
              No open position. Liquidation guard is idle.
            </div>
          );
        }
        const distPct =
          primaryPosition.liquidationPrice && primaryPosition.markPrice > 0
            ? ((primaryPosition.markPrice - primaryPosition.liquidationPrice) /
                primaryPosition.markPrice) *
              100
            : null;
        const absDistPct = distPct !== null ? Math.abs(distPct) : 0;
        const safeRatio = Math.min(100, Math.max(8, (absDistPct / 20) * 100));

        return (
          <div className="flex h-full flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-slate-400 uppercase">
                <Gauge className="h-3.5 w-3.5 text-rose-400" />
                <span>Liquidation Guard</span>
              </div>
              <span className="font-mono-num rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">
                {primaryPosition.leverage}x {primaryPosition.marginMode}
              </span>
            </div>

            <div className="rounded-xl border border-white/8 bg-slate-950/60 p-3.5">
              <div className="text-[11px] text-slate-400">Liquidation Price</div>
              <div className="font-mono-num mt-1 text-2xl font-bold text-rose-300">
                {formatPrice(primaryPosition.liquidationPrice, 1)}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-slate-400">Distance from Mark</span>
                <span
                  className={`font-mono-num font-bold ${
                    absDistPct > 10
                      ? 'text-emerald-300'
                      : absDistPct > 5
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {absDistPct.toFixed(2)}% buffer
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    absDistPct > 10
                      ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                      : absDistPct > 5
                        ? 'bg-amber-400'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${safeRatio}%` }}
                />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Entry Price</span>
                <span className="font-mono-num text-slate-200">
                  {formatPrice(primaryPosition.entryPrice, 1)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Current Mark</span>
                <AnimatedNumber
                  value={primaryPosition.markPrice}
                  formatter={(v) => formatPrice(v, 1)}
                  className="text-cyan-300"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Position Margin</span>
                <span className="font-mono-num text-slate-200">
                  {formatMoney(primaryPosition.margin, currency, usdToInrRate, hideBalances)}
                </span>
              </div>
            </div>
          </div>
        );
      }

      case 'open-positions': {
        return (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-slate-400 uppercase">
                <Layers className="h-3.5 w-3.5 text-cyan-400" />
                <span>Open Positions ({positions.length})</span>
              </div>
              <span className="text-[11px] text-slate-400">
                {primaryPosition
                  ? `Contract size from API (${primaryPosition.contractValue} ${primaryPosition.contractUnitCurrency}/contract)`
                  : 'Contract specs loaded dynamically from /v2/products'}
              </span>
            </div>

            {positions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700/70 py-8 text-center text-sm text-slate-400">
                No open margined positions on Delta Exchange India.
              </div>
            ) : (
              <>
                {/* Phone Card View (no horizontal table scroll) */}
                <div className="space-y-2.5 md:hidden">
                  {positions.map((pos) => {
                    const liqDistPct =
                      pos.liquidationPrice && pos.markPrice > 0
                        ? (Math.abs(pos.markPrice - pos.liquidationPrice) /
                            pos.markPrice) *
                          100
                        : null;
                    const pnlPctOnMargin =
                      pos.margin > 0 ? (pos.unrealizedPnl / pos.margin) * 100 : 0;

                    return (
                      <div
                        key={pos.id}
                        className="rounded-xl border border-white/10 bg-slate-950/60 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-bold text-white">
                              {pos.productSymbol}
                            </span>
                            <span
                              className={`font-mono-num rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                pos.side === 'long'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {pos.side} {pos.leverage}x
                            </span>
                          </div>
                          <div className="text-right">
                            <AnimatedNumber
                              value={pos.unrealizedPnl}
                              hideValue={hideBalances}
                              formatter={(v) =>
                                formatMoney(v, currency, usdToInrRate, false, {
                                  signed: true,
                                })
                              }
                              className={`text-sm font-bold ${
                                pos.unrealizedPnl >= 0
                                  ? 'text-emerald-300'
                                  : 'text-rose-300'
                              }`}
                            />
                            <div
                              className={`font-mono-num text-[10px] ${
                                pnlPctOnMargin >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {hideBalances ? '••%' : formatPercent(pnlPctOnMargin)} ROE
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/5 pt-2.5 text-xs">
                          <div>
                            <div className="text-[10px] text-slate-500">Size</div>
                            <div className="font-mono-num text-slate-200">
                              {hideBalances
                                ? '••••'
                                : formatBtcQty(pos.sizeContracts, pos.contractValue)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">Margin</div>
                            <div className="font-mono-num text-slate-200">
                              {formatMoney(
                                pos.margin,
                                currency,
                                usdToInrRate,
                                hideBalances,
                              )}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">Entry → Mark</div>
                            <div className="font-mono-num text-slate-200">
                              {formatPrice(pos.entryPrice, 1)} →{' '}
                              <span className="text-cyan-300">
                                {formatPrice(pos.markPrice, 1)}
                              </span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">Liquidation</div>
                            <div className="font-mono-num text-rose-300">
                              {formatPrice(pos.liquidationPrice, 1)}
                              {liqDistPct !== null && (
                                <span className="ml-1 text-[10px] text-slate-400">
                                  ({liqDistPct.toFixed(1)}%)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] tracking-wider text-slate-400 uppercase">
                      <th className="pb-2.5 font-medium">Contract</th>
                      <th className="pb-2.5 font-medium">Side / Lev</th>
                      <th className="pb-2.5 font-medium">Size</th>
                      <th className="pb-2.5 font-medium">Entry</th>
                      <th className="pb-2.5 font-medium">Mark</th>
                      <th className="pb-2.5 font-medium">Liq. Price</th>
                      <th className="pb-2.5 font-medium">Margin</th>
                      <th className="pb-2.5 text-right font-medium">Unrealized P&L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {positions.map((pos) => {
                      const liqDistPct =
                        pos.liquidationPrice && pos.markPrice > 0
                          ? (Math.abs(pos.markPrice - pos.liquidationPrice) /
                              pos.markPrice) *
                            100
                          : null;
                      const pnlPctOnMargin =
                        pos.margin > 0 ? (pos.unrealizedPnl / pos.margin) * 100 : 0;

                      return (
                        <tr key={pos.id} className="hover:bg-white/[0.025]">
                          <td className="py-3 font-semibold text-white">
                            {pos.productSymbol}
                          </td>
                          <td className="py-3">
                            <span
                              className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                pos.side === 'long'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {pos.side} {pos.leverage}x
                            </span>
                          </td>
                          <td className="font-mono-num py-3 text-slate-200">
                            <div>
                              {hideBalances
                                ? '••••'
                                : formatBtcQty(pos.sizeContracts, pos.contractValue)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {hideBalances ? '•• cts' : `${pos.sizeContracts} contracts`}
                            </div>
                          </td>
                          <td className="font-mono-num py-3 text-slate-200">
                            {formatPrice(pos.entryPrice, 1)}
                          </td>
                          <td className="py-3">
                            <AnimatedNumber
                              value={pos.markPrice}
                              formatter={(v) => formatPrice(v, 1)}
                              className="text-cyan-300"
                            />
                          </td>
                          <td className="font-mono-num py-3 text-rose-300">
                            <div>{formatPrice(pos.liquidationPrice, 1)}</div>
                            {liqDistPct !== null && (
                              <div className="text-[10px] text-slate-400">
                                {liqDistPct.toFixed(2)}% away
                              </div>
                            )}
                          </td>
                          <td className="font-mono-num py-3 text-slate-200">
                            {formatMoney(pos.margin, currency, usdToInrRate, hideBalances)}
                          </td>
                          <td className="py-3 text-right">
                            <AnimatedNumber
                              value={pos.unrealizedPnl}
                              hideValue={hideBalances}
                              formatter={(v) =>
                                formatMoney(v, currency, usdToInrRate, false, {
                                  signed: true,
                                })
                              }
                              className={`text-sm font-bold ${
                                pos.unrealizedPnl >= 0
                                  ? 'text-emerald-300'
                                  : 'text-rose-300'
                              }`}
                            />
                            <div
                              className={`font-mono-num text-[10px] ${
                                pnlPctOnMargin >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {hideBalances ? '••%' : formatPercent(pnlPctOnMargin)} ROE
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        );
      }

      case 'equity-curve': {
        return (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-slate-400 uppercase">
                  <TrendingUp className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Equity Curve (Trading P&L Only)</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Deposits & withdrawals excluded so slope reflects real trading edge.
                </p>
              </div>
              <div className="font-mono-num text-xs text-slate-300">
                Max DD:{' '}
                <span className="text-rose-300">
                  {analytics.maxDrawdownPct.toFixed(2)}%
                </span>
              </div>
            </div>

            <EquityCurveChart
              points={filteredEquityCurve}
              currency={currency}
              usdToInrRate={usdToInrRate}
              hideBalances={hideBalances}
              height={240}
            />
          </div>
        );
      }

      case 'quick-analytics': {
        return (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium tracking-wider text-slate-400 uppercase">
                Edge Snapshot
              </span>
              <button
                type="button"
                onClick={() => setActivePage('analytics')}
                className="text-xs font-medium text-cyan-300 hover:underline"
              >
                Full Analytics →
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Win Rate</div>
                <div className="font-mono-num mt-1 text-xl font-bold text-white">
                  {analytics.winRatePct !== null
                    ? `${analytics.winRatePct.toFixed(1)}%`
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {analytics.wins}W / {analytics.losses}L
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Profit Factor</div>
                <div className="font-mono-num mt-1 text-xl font-bold text-cyan-300">
                  {analytics.profitFactor !== null
                    ? analytics.profitFactor.toFixed(2)
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {analytics.tradeCount} closed trades
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Expectancy</div>
                <div
                  className={`font-mono-num mt-1 text-base font-bold ${
                    (analytics.expectancyUsd ?? 0) >= 0
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                  }`}
                >
                  {analytics.expectancyUsd !== null
                    ? formatMoney(
                        analytics.expectancyUsd,
                        currency,
                        usdToInrRate,
                        hideBalances,
                        { signed: true },
                      )
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Streak</div>
                <div className="font-mono-num mt-1 flex items-center gap-1.5 text-base font-bold text-amber-300">
                  <Flame className="h-4 w-4" />
                  {analytics.currentStreak.count > 0
                    ? `${analytics.currentStreak.count} ${analytics.currentStreak.type}`
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        );
      }

      case 'fees-funding': {
        return (
          <div className="space-y-3">
            <div className="text-xs font-medium tracking-wider text-slate-400 uppercase">
              Fees & Funding Impact (Active Filter)
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Gross P&L</div>
                <div className="font-mono-num mt-1 text-base font-bold text-slate-100">
                  {formatMoney(
                    analytics.totalGrossPnlUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Trading Fees</div>
                <div className="font-mono-num mt-1 text-base font-bold text-rose-300">
                  {formatMoney(
                    -analytics.totalFeesUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Funding</div>
                <div
                  className={`font-mono-num mt-1 text-base font-bold ${
                    analytics.totalFundingUsd >= 0 ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {formatMoney(
                    analytics.totalFundingUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Fees & funding are deducted once in net P&L and verified against Delta wallet ledger.
            </p>
          </div>
        );
      }

      case 'risk-pulse': {
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium tracking-wider text-slate-400 uppercase">
                Live Risk Pulse
              </span>
              <button
                type="button"
                onClick={() => setActivePage('risk')}
                className="text-xs font-medium text-cyan-300 hover:underline"
              >
                Risk Page →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Effective Leverage</div>
                <div className="font-mono-num mt-1 text-lg font-bold text-cyan-300">
                  {risk.effectiveLeverage.toFixed(2)}x
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] text-slate-400">Gross Exposure</div>
                <div className="font-mono-num mt-1 text-lg font-bold text-slate-100">
                  {formatMoney(
                    risk.totalNotionalUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                  )}
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              {risk.warnings.map((w, i) => (
                <div
                  key={i}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                    w.level === 'critical'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                      : w.level === 'warning'
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  {w.level === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{w.message}</span>
                </div>
              ))}
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Command Center Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          <span className="font-mono-num text-slate-300">
            {lastUpdatedIso ? formatIstDateTime(lastUpdatedIso) : 'Awaiting sync...'}
          </span>
          <span className="mx-2 text-slate-600">|</span>
          <span>
            Showing <strong className="text-slate-200">{filteredTrades.length}</strong>{' '}
            trades in range
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              editMode
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                : 'border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{editMode ? 'Done Customizing' : 'Customize Cards'}</span>
          </button>

          {editMode && (
            <button
              type="button"
              onClick={resetLayout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-violet-400/40 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Layout</span>
            </button>
          )}
        </div>
      </div>

      {/* Add Hidden Cards Drawer when Customizing */}
      {editMode && (
        <div className="glass-card rounded-2xl border-cyan-500/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-cyan-200">
                Card Library — Add or Restore Cards
              </div>
              <div className="text-[11px] text-slate-400">
                Your order and visibility preferences are automatically saved.
              </div>
            </div>
          </div>

          {hiddenCards.length === 0 ? (
            <div className="mt-3 text-xs text-slate-400">
              All available dashboard cards are currently visible.
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {hiddenCards.map((item) => {
                const meta = DASHBOARD_CARDS_CATALOG.find((c) => c.id === item.id);
                if (!meta) return null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleCardVisibility(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{meta.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bento Dashboard Grid (Phone 1-col, Tablet 2-col/12-col, Desktop 12-col) */}
      <div className="grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-12">
        {visibleCards.map((item, idx) => {
          const meta = DASHBOARD_CARDS_CATALOG.find((c) => c.id === item.id);
          if (!meta) return null;
          const spanClass = SPAN_CLASS[meta.defaultSpan] ?? 'lg:col-span-6';
          const accent =
            item.id === 'account-value' || item.id === 'btc-live-chart'
              ? 'cyan'
              : item.id === 'net-pnl-periods' || item.id === 'equity-curve'
                ? 'violet'
                : item.id === 'margin-liquidation'
                  ? 'rose'
                  : 'none';

          if (skeletonPreview || loadingInitial) {
            return (
              <div key={item.id} className={spanClass}>
                <SkeletonCard rows={item.id === 'btc-live-chart' ? 6 : 3} />
              </div>
            );
          }

          return (
            <div key={item.id} className={spanClass}>
              <GlassCard
                accent={accent}
                editMode={editMode}
                cardTitle={meta.title}
                canMoveUp={idx > 0}
                canMoveDown={idx < visibleCards.length - 1}
                onMoveUp={() => moveCard(item.id, 'up')}
                onMoveDown={() => moveCard(item.id, 'down')}
                onHide={() => toggleCardVisibility(item.id)}
                className="h-full"
              >
                {renderCardBody(item.id)}
              </GlassCard>
            </div>
          );
        })}
      </div>
    </div>
  );
}
