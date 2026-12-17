import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { useTerminal } from '../context/terminalStore';
import {
  computeAnalytics,
  computePeriodNetPnl,
  computeRiskSummary,
} from '../utils/analytics';
import { formatBtcQty, formatMoney, formatPrice } from '../utils/format';

export function RiskPage() {
  const {
    positions,
    walletBalances,
    allTrades,
    startingCapitalUsd,
    currency,
    usdToInrRate,
    hideBalances,
    skeletonPreview,
  } = useTerminal();

  const unrealizedTotal = useMemo(
    () => positions.reduce((sum, p) => sum + p.unrealizedPnl, 0),
    [positions],
  );
  const primaryWallet =
    walletBalances.find((w) => w.balance > 0) ?? walletBalances[0];
  const equityUsd = (primaryWallet?.balance ?? 0) + unrealizedTotal;
  const periodPnl = useMemo(() => computePeriodNetPnl(allTrades), [allTrades]);
  const analytics = useMemo(
    () => computeAnalytics(allTrades, startingCapitalUsd),
    [allTrades, startingCapitalUsd],
  );
  const risk = useMemo(
    () => computeRiskSummary(positions, equityUsd, periodPnl.todayUsd),
    [positions, equityUsd, periodPnl.todayUsd],
  );

  if (skeletonPreview) {
    return (
      <div className="space-y-4">
        <SkeletonCard rows={3} />
        <SkeletonCard rows={4} />
      </div>
    );
  }

  const levBarPct = Math.min(100, (risk.effectiveLeverage / 20) * 100);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard accent="cyan">
          <div className="text-[11px] text-slate-400 uppercase">Gross Exposure</div>
          <AnimatedNumber
            value={risk.totalNotionalUsd}
            hideValue={hideBalances}
            formatter={(v) => formatMoney(v, currency, usdToInrRate, false)}
            className="mt-2 block text-2xl font-bold text-white"
          />
          <div className="mt-1 text-[11px] text-slate-400">
            Active open notional value
          </div>
        </GlassCard>

        <GlassCard accent="violet">
          <div className="text-[11px] text-slate-400 uppercase">Effective Leverage</div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-cyan-300">
            {risk.effectiveLeverage.toFixed(2)}x
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
            <div
              className={`h-full rounded-full ${
                risk.effectiveLeverage >= 10
                  ? 'bg-rose-500'
                  : risk.effectiveLeverage >= 5
                    ? 'bg-amber-400'
                    : 'bg-cyan-400'
              }`}
              style={{ width: `${levBarPct}%` }}
            />
          </div>
        </GlassCard>

        <GlassCard accent="rose">
          <div className="text-[11px] text-slate-400 uppercase">
            Nearest Liq. Distance
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-emerald-300">
            {risk.nearestLiquidationDistPct !== null
              ? `${risk.nearestLiquidationDistPct.toFixed(2)}%`
              : 'No Open Pos'}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Buffer from current mark price
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-[11px] text-slate-400 uppercase">
            Historical Max Drawdown
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-rose-300">
            {analytics.maxDrawdownPct.toFixed(2)}%
          </div>
          <div className="font-mono-num mt-1 text-[11px] text-slate-400">
            {formatMoney(
              -analytics.maxDrawdownUsd,
              currency,
              usdToInrRate,
              hideBalances,
              { signed: true },
            )}
          </div>
        </GlassCard>
      </div>

      {/* Risk Warnings */}
      <GlassCard accent="rose">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          <span>Active Risk Warnings & Guards</span>
        </div>
        <div className="space-y-2">
          {risk.warnings.map((w, idx) => (
            <div
              key={idx}
              className={`flex items-center gap-3 rounded-xl border p-3 text-xs ${
                w.level === 'critical'
                  ? 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                  : w.level === 'warning'
                    ? 'border-amber-500/40 bg-amber-500/12 text-amber-200'
                    : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              {w.level === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Per-Position Risk Breakdown */}
      <GlassCard accent="cyan">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
            <Gauge className="h-4 w-4 text-cyan-400" />
            <span>Position Liquidation Stress Map</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Read-Only Monitor
          </span>
        </div>

        {positions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/70 py-8 text-center text-xs text-slate-400">
            No open positions to evaluate.
          </div>
        ) : (
          <div className="space-y-3">
            {positions.map((pos) => {
              const notional =
                Math.abs(pos.sizeContracts) * pos.contractValue * pos.markPrice;
              const distPct =
                pos.liquidationPrice && pos.markPrice > 0
                  ? (Math.abs(pos.markPrice - pos.liquidationPrice) / pos.markPrice) *
                    100
                  : null;
              return (
                <div
                  key={pos.id}
                  className="rounded-xl border border-white/10 bg-slate-950/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {pos.productSymbol}
                      </span>
                      <span className="font-mono-num rounded bg-white/10 px-2 py-0.5 text-[11px] text-cyan-300">
                        {pos.side.toUpperCase()} · {pos.leverage}x {pos.marginMode}
                      </span>
                    </div>
                    <span className="font-mono-num text-xs text-slate-300">
                      Notional:{' '}
                      {formatMoney(notional, currency, usdToInrRate, hideBalances)} (
                      {hideBalances
                        ? '••••'
                        : formatBtcQty(pos.sizeContracts, pos.contractValue)}
                      )
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-slate-500">Entry</div>
                      <div className="font-mono-num text-slate-200">
                        {formatPrice(pos.entryPrice, 1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Mark</div>
                      <div className="font-mono-num text-cyan-300">
                        {formatPrice(pos.markPrice, 1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Liquidation</div>
                      <div className="font-mono-num text-rose-300">
                        {formatPrice(pos.liquidationPrice, 1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Safety Buffer</div>
                      <div className="font-mono-num font-bold text-emerald-300">
                        {distPct !== null ? `${distPct.toFixed(2)}%` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
