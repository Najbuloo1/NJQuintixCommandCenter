import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { useTerminal } from '../context/terminalStore';
import { computeAnalytics } from '../utils/analytics';
import { convertUsdToDisplay, formatDuration, formatMoney } from '../utils/format';

export function AnalyticsPage() {
  const {
    filteredTrades,
    startingCapitalUsd,
    currency,
    usdToInrRate,
    hideBalances,
    skeletonPreview,
  } = useTerminal();

  const stats = useMemo(
    () => computeAnalytics(filteredTrades, startingCapitalUsd),
    [filteredTrades, startingCapitalUsd],
  );

  const hourChartData = useMemo(
    () =>
      stats.byHourIst.map((b) => ({
        label: b.label,
        pnl: Number(convertUsdToDisplay(b.netPnlUsd, currency, usdToInrRate).toFixed(2)),
        rawUsd: b.netPnlUsd,
        count: b.count,
      })),
    [stats.byHourIst, currency, usdToInrRate],
  );

  const weekdayChartData = useMemo(
    () =>
      stats.byWeekdayIst.map((b) => ({
        weekday: b.weekday,
        pnl: Number(convertUsdToDisplay(b.netPnlUsd, currency, usdToInrRate).toFixed(2)),
        rawUsd: b.netPnlUsd,
        count: b.count,
        wins: b.wins,
      })),
    [stats.byWeekdayIst, currency, usdToInrRate],
  );

  if (skeletonPreview) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonCard key={i} rows={2} />
        ))}
      </div>
    );
  }

  const kpis = [
    {
      label: 'Win Rate',
      value: stats.winRatePct !== null ? `${stats.winRatePct.toFixed(1)}%` : '—',
      sub: `${stats.wins} Wins · ${stats.losses} Losses`,
      tone: 'text-cyan-300',
    },
    {
      label: 'Profit Factor',
      value: stats.profitFactor !== null ? stats.profitFactor.toFixed(2) : '—',
      sub: 'Gross Wins / Gross Losses',
      tone: 'text-violet-300',
    },
    {
      label: 'Avg Win / Avg Loss',
      value: `${
        stats.avgWinUsd !== null
          ? formatMoney(stats.avgWinUsd, currency, usdToInrRate, hideBalances, {
              signed: true,
            })
          : '—'
      } / ${
        stats.avgLossUsd !== null
          ? formatMoney(stats.avgLossUsd, currency, usdToInrRate, hideBalances, {
              signed: true,
            })
          : '—'
      }`,
      sub: 'Per winning vs losing trade',
      tone: 'text-white',
    },
    {
      label: 'Expectancy / Trade',
      value:
        stats.expectancyUsd !== null
          ? formatMoney(stats.expectancyUsd, currency, usdToInrRate, hideBalances, {
              signed: true,
            })
          : '—',
      sub: `Avg Hold: ${
        stats.avgHoldingSeconds !== null ? formatDuration(stats.avgHoldingSeconds) : '—'
      }`,
      tone: (stats.expectancyUsd ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300',
    },
    {
      label: 'Max Drawdown',
      value: `${stats.maxDrawdownPct.toFixed(2)}%`,
      sub: formatMoney(-stats.maxDrawdownUsd, currency, usdToInrRate, hideBalances, {
        signed: true,
      }),
      tone: 'text-rose-300',
    },
    {
      label: 'Streaks (Win / Loss)',
      value: `${stats.maxWinStreak}W / ${stats.maxLossStreak}L`,
      sub:
        stats.currentStreak.count > 0
          ? `Current: ${stats.currentStreak.count} ${stats.currentStreak.type}`
          : 'No active streak',
      tone: 'text-amber-300',
    },
    {
      label: 'Long Performance',
      value: formatMoney(
        stats.longStats.netPnlUsd,
        currency,
        usdToInrRate,
        hideBalances,
        { signed: true },
      ),
      sub: `${stats.longStats.count} trades · ${
        stats.longStats.winRatePct !== null
          ? `${stats.longStats.winRatePct.toFixed(1)}% WR`
          : '—'
      }`,
      tone: stats.longStats.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300',
    },
    {
      label: 'Short Performance',
      value: formatMoney(
        stats.shortStats.netPnlUsd,
        currency,
        usdToInrRate,
        hideBalances,
        { signed: true },
      ),
      sub: `${stats.shortStats.count} trades · ${
        stats.shortStats.winRatePct !== null
          ? `${stats.shortStats.winRatePct.toFixed(1)}% WR`
          : '—'
      }`,
      tone: stats.shortStats.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300',
    },
  ];

  return (
    <div className="space-y-4">
      {/* KPI Bento Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <GlassCard key={kpi.label} accent="cyan">
            <div className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              {kpi.label}
            </div>
            <div className={`font-mono-num mt-2 text-xl font-bold ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="font-mono-num mt-1 text-[11px] text-slate-400">
              {kpi.sub}
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Charts: By IST Hour & By Weekday */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <GlassCard accent="violet" className="md:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-white">
                Net P&L by Hour of Day (IST)
              </h2>
              <p className="text-[11px] text-slate-400">
                Grouped by entry timestamp in Asia/Kolkata
              </p>
            </div>
          </div>

          <div className="h-60 w-full sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourChartData}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  interval={2}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    hideBalances ? '••' : currency === 'INR' ? `₹${v}` : `$${v}`
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    background: '#090f1e',
                    border: '1px solid rgba(34,211,238,0.28)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(_value, _name, item) => {
                    const payload = item.payload as { rawUsd: number; count: number };
                    return [
                      `${formatMoney(
                        payload.rawUsd,
                        currency,
                        usdToInrRate,
                        hideBalances,
                        { signed: true },
                      )} (${payload.count} trades)`,
                      'Net P&L',
                    ];
                  }}
                />
                <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                  {hourChartData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.pnl >= 0 ? '#10b981' : '#f43f5e'}
                      fillOpacity={entry.count === 0 ? 0.15 : 0.85}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard accent="cyan" className="md:col-span-5">
          <div className="mb-3">
            <h2 className="font-display text-sm font-bold text-white">
              Net P&L by Weekday (IST)
            </h2>
            <p className="text-[11px] text-slate-400">
              Identifies strongest and weakest trading sessions
            </p>
          </div>

          <div className="h-60 w-full sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdayChartData}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis
                  dataKey="weekday"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    hideBalances ? '••' : currency === 'INR' ? `₹${v}` : `$${v}`
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    background: '#090f1e',
                    border: '1px solid rgba(139,92,246,0.35)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(_value, _name, item) => {
                    const payload = item.payload as {
                      rawUsd: number;
                      count: number;
                      wins: number;
                    };
                    return [
                      `${formatMoney(
                        payload.rawUsd,
                        currency,
                        usdToInrRate,
                        hideBalances,
                        { signed: true },
                      )} · ${payload.wins}/${payload.count} wins`,
                      'Net P&L',
                    ];
                  }}
                />
                <Bar dataKey="pnl" radius={[6, 6, 0, 0]}>
                  {weekdayChartData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.pnl >= 0 ? '#22d3ee' : '#f43f5e'}
                      fillOpacity={entry.count === 0 ? 0.15 : 0.88}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
