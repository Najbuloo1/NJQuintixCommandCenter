import { useMemo, useState } from 'react';
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { useTerminal } from '../context/terminalStore';
import type { TradeRecord } from '../types/trading';
import { formatIstTimeOnly, formatMoney, getIstDateKey } from '../utils/format';

function getMonthLabel(year: number, monthZeroIdx: number): string {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(Date.UTC(year, monthZeroIdx, 15)));
}

export function CalendarPage() {
  const {
    filteredTrades,
    currency,
    usdToInrRate,
    hideBalances,
    skeletonPreview,
    lastUpdatedIso,
    setSelectedTradeForInspector,
    setActivePage,
  } = useTerminal();

  const [initDate] = useState(() => getIstDateKey(lastUpdatedIso ?? new Date()));
  const [initY, initM] = initDate.split('-').map(Number);
  const [cursorYear, setCursorYear] = useState(initY);
  const [cursorMonth, setCursorMonth] = useState(initM - 1); // 0..11
  const [selectedDayKey, setSelectedDayKey] = useState<string>(initDate);

  const monthPrefix = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;

  const dailyBuckets = useMemo(() => {
    const map = new Map<string, { netPnlUsd: number; trades: TradeRecord[] }>();
    for (const t of filteredTrades) {
      const key = getIstDateKey(t.exitTime);
      const existing = map.get(key) ?? { netPnlUsd: 0, trades: [] };
      existing.netPnlUsd += t.netPnlUsd;
      existing.trades.push(t);
      map.set(key, existing);
    }
    return map;
  }, [filteredTrades]);

  const monthCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(cursorYear, cursorMonth, 1));
    const startWeekdayMonFirst = (firstDayUtc.getUTCDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const daysInMonth = new Date(Date.UTC(cursorYear, cursorMonth + 1, 0)).getUTCDate();

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
      netPnlUsd: number;
      tradeCount: number;
    }> = [];

    for (let i = 0; i < startWeekdayMonFirst; i += 1) {
      cells.push({ dateKey: null, dayNum: null, netPnlUsd: 0, tradeCount: 0 });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${monthPrefix}-${String(day).padStart(2, '0')}`;
      const bucket = dailyBuckets.get(key);
      cells.push({
        dateKey: key,
        dayNum: day,
        netPnlUsd: bucket?.netPnlUsd ?? 0,
        tradeCount: bucket?.trades.length ?? 0,
      });
    }
    return cells;
  }, [cursorYear, cursorMonth, monthPrefix, dailyBuckets]);

  const maxAbsDayPnl = useMemo(() => {
    let maxAbs = 1;
    for (const cell of monthCells) {
      if (cell.tradeCount > 0) {
        maxAbs = Math.max(maxAbs, Math.abs(cell.netPnlUsd));
      }
    }
    return maxAbs;
  }, [monthCells]);

  const monthTotalPnl = useMemo(
    () =>
      monthCells.reduce((sum, cell) => sum + (cell.tradeCount > 0 ? cell.netPnlUsd : 0), 0),
    [monthCells],
  );

  const selectedDayTrades = dailyBuckets.get(selectedDayKey)?.trades ?? [];
  const selectedDayNet = dailyBuckets.get(selectedDayKey)?.netPnlUsd ?? 0;

  const shiftMonth = (delta: number) => {
    const nextDate = new Date(Date.UTC(cursorYear, cursorMonth + delta, 1));
    setCursorYear(nextDate.getUTCFullYear());
    setCursorMonth(nextDate.getUTCMonth());
  };

  if (skeletonPreview) {
    return <SkeletonCard rows={8} />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
      {/* Heatmap Calendar */}
      <GlassCard accent="cyan" className="md:col-span-7 xl:col-span-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-cyan-400" />
            <h2 className="font-display text-base font-bold text-white">
              {getMonthLabel(cursorYear, cursorMonth)} (IST)
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="font-mono-num text-xs text-slate-300">
              Month Net:{' '}
              <span
                className={`font-bold ${
                  monthTotalPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {formatMoney(monthTotalPnl, currency, usdToInrRate, hideBalances, {
                  signed: true,
                })}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-cyan-400/40 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-cyan-400/40 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Weekday Header */}
        <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-400">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        {/* Day Cells */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {monthCells.map((cell, idx) => {
            if (!cell.dateKey || cell.dayNum === null) {
              return <div key={`empty-${idx}`} className="h-14 sm:h-20" />;
            }

            const isSelected = cell.dateKey === selectedDayKey;
            const intensity =
              cell.tradeCount > 0
                ? Math.max(0.18, Math.min(0.85, Math.abs(cell.netPnlUsd) / maxAbsDayPnl))
                : 0;

            const bgStyle =
              cell.tradeCount === 0
                ? undefined
                : cell.netPnlUsd >= 0
                  ? { backgroundColor: `rgba(16, 185, 129, ${intensity * 0.38})` }
                  : { backgroundColor: `rgba(244, 63, 94, ${intensity * 0.38})` };

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => setSelectedDayKey(cell.dateKey!)}
                style={bgStyle}
                className={`flex h-14 flex-col justify-between rounded-xl border p-1 text-left transition sm:h-20 sm:p-2 ${
                  isSelected
                    ? 'border-cyan-400 ring-1 ring-cyan-400/50'
                    : cell.tradeCount > 0
                      ? cell.netPnlUsd >= 0
                        ? 'border-emerald-500/30 hover:border-emerald-400/60'
                        : 'border-rose-500/30 hover:border-rose-400/60'
                      : 'border-white/5 bg-white/[0.02] hover:border-white/15'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-[11px] font-semibold text-slate-300">
                    {cell.dayNum}
                  </span>
                  {cell.tradeCount > 0 && (
                    <span className="font-mono-num hidden rounded bg-black/35 px-1 text-[9px] text-slate-300 sm:inline">
                      {cell.tradeCount}T
                    </span>
                  )}
                </div>

                {cell.tradeCount > 0 ? (
                  <div
                    className={`font-mono-num truncate text-[10px] font-bold sm:text-xs ${
                      cell.netPnlUsd >= 0 ? 'text-emerald-200' : 'text-rose-200'
                    }`}
                  >
                    {formatMoney(cell.netPnlUsd, currency, usdToInrRate, hideBalances, {
                      signed: true,
                      compact: true,
                    })}
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-600">—</span>
                )}
              </button>
            );
          })}
        </div>
      </GlassCard>

      {/* Selected Day Trades Drawer */}
      <GlassCard accent="violet" className="md:col-span-5 xl:col-span-4">
        <div className="mb-3 border-b border-white/10 pb-3">
          <div className="text-[11px] tracking-wider text-slate-400 uppercase">
            Selected IST Day
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="font-mono-num text-base font-bold text-white">
              {selectedDayKey}
            </span>
            <span
              className={`font-mono-num text-sm font-bold ${
                selectedDayNet >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {formatMoney(selectedDayNet, currency, usdToInrRate, hideBalances, {
                signed: true,
              })}
            </span>
          </div>
        </div>

        {selectedDayTrades.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/70 py-10 text-center text-xs text-slate-400">
            No closed trades on {selectedDayKey} within active filters.
          </div>
        ) : (
          <div className="space-y-2.5">
            {selectedDayTrades.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-white/10 bg-slate-950/60 p-3"
              >
                <div className="flex items-center justify-between">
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
                    className={`font-mono-num text-xs font-bold ${
                      t.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {formatMoney(t.netPnlUsd, currency, usdToInrRate, hideBalances, {
                      signed: true,
                    })}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-mono-num">{formatIstTimeOnly(t.exitTime)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTradeForInspector(t);
                      setActivePage('trades');
                    }}
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                  >
                    <span>Inspect Chart</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
