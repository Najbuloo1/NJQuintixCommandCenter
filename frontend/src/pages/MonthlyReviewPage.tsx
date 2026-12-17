import { useMemo, useState } from 'react';
import { Award, CheckCircle2, FileText, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { useTerminal } from '../context/terminalStore';
import { computeAnalytics } from '../utils/analytics';
import { formatIstShortDate, formatMoney, getIstDateKey } from '../utils/format';

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 15));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 15)));
}

export function MonthlyReviewPage() {
  const {
    allTrades,
    startingCapitalUsd,
    currency,
    usdToInrRate,
    hideBalances,
    monthlyNotes,
    saveMonthlyNote,
    skeletonPreview,
    lastUpdatedIso,
  } = useTerminal();

  const [fallbackMonth] = useState(() => getIstDateKey(new Date()).slice(0, 7));
  const currentMonthRef = lastUpdatedIso
    ? getIstDateKey(lastUpdatedIso).slice(0, 7)
    : fallbackMonth;

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(currentMonthRef);
    for (const t of allTrades) {
      set.add(getIstDateKey(t.exitTime).slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [allTrades, currentMonthRef]);

  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => availableMonths[0] ?? currentMonthRef,
  );
  const prevMonthKey = shiftMonthKey(selectedMonth, -1);

  const [draftSavedFlash, setDraftSavedFlash] = useState(false);

  const currentTrades = useMemo(
    () =>
      allTrades.filter((t) => getIstDateKey(t.exitTime).slice(0, 7) === selectedMonth),
    [allTrades, selectedMonth],
  );
  const prevTrades = useMemo(
    () =>
      allTrades.filter((t) => getIstDateKey(t.exitTime).slice(0, 7) === prevMonthKey),
    [allTrades, prevMonthKey],
  );

  const currStats = useMemo(
    () => computeAnalytics(currentTrades, startingCapitalUsd),
    [currentTrades, startingCapitalUsd],
  );
  const prevStats = useMemo(
    () => computeAnalytics(prevTrades, startingCapitalUsd),
    [prevTrades, startingCapitalUsd],
  );

  const observations = useMemo(() => {
    if (currStats.tradeCount === 0) {
      return ['No closed trades recorded in this month yet.'];
    }
    const notes: string[] = [];

    // 1. Month vs previous month delta
    if (prevStats.tradeCount > 0) {
      const diff = currStats.totalNetPnlUsd - prevStats.totalNetPnlUsd;
      notes.push(
        `Net P&L is ${diff >= 0 ? 'up' : 'down'} by ${formatMoney(
          Math.abs(diff),
          currency,
          usdToInrRate,
          hideBalances,
        )} compared to ${formatMonthTitle(prevMonthKey)}.`,
      );
    }

    // 2. Long vs short edge
    if (currStats.longStats.count > 0 && currStats.shortStats.count > 0) {
      const betterSide =
        currStats.longStats.netPnlUsd >= currStats.shortStats.netPnlUsd ? 'Longs' : 'Shorts';
      const betterVal = Math.max(
        currStats.longStats.netPnlUsd,
        currStats.shortStats.netPnlUsd,
      );
      notes.push(
        `${betterSide} generated stronger performance (${formatMoney(
          betterVal,
          currency,
          usdToInrRate,
          hideBalances,
          { signed: true },
        )} net across ${
          betterSide === 'Longs' ? currStats.longStats.count : currStats.shortStats.count
        } trades).`,
      );
    }

    // 3. Fee drag insight
    if (currStats.totalGrossPnlUsd > 0) {
      const feeRatio = (currStats.totalFeesUsd / currStats.totalGrossPnlUsd) * 100;
      notes.push(
        `Trading commissions consumed ${feeRatio.toFixed(1)}% of gross profits this month.`,
      );
    }

    // 4. Mistake pattern from journal
    const mistakeCounts = new Map<string, number>();
    for (const t of currentTrades) {
      for (const m of t.journal?.mistakes ?? []) {
        mistakeCounts.set(m, (mistakeCounts.get(m) ?? 0) + 1);
      }
    }
    const topMistake = Array.from(mistakeCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topMistake) {
      notes.push(
        `Most frequent journaled mistake: "${topMistake[0]}" (${topMistake[1]} trade${
          topMistake[1] > 1 ? 's' : ''
        }).`,
      );
    }

    return notes;
  }, [
    currStats,
    prevStats,
    prevMonthKey,
    currentTrades,
    currency,
    usdToInrRate,
    hideBalances,
  ]);

  if (skeletonPreview) {
    return (
      <div className="space-y-4">
        <SkeletonCard rows={3} />
        <SkeletonCard rows={5} />
      </div>
    );
  }

  const pnlDelta = currStats.totalNetPnlUsd - prevStats.totalNetPnlUsd;

  return (
    <div className="space-y-4">
      {/* Month Selector */}
      <GlassCard accent="cyan">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Monthly Performance Review
            </h2>
            <p className="text-xs text-slate-400">
              Comparing {formatMonthTitle(selectedMonth)} against{' '}
              {formatMonthTitle(prevMonthKey)}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {availableMonths.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMonth(m)}
                className={`font-mono-num rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  selectedMonth === m
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </GlassCard>

      {/* Comparison Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard>
          <div className="text-[11px] text-slate-400 uppercase">This Month Net P&L</div>
          <div
            className={`font-mono-num mt-2 text-2xl font-bold ${
              currStats.totalNetPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {formatMoney(currStats.totalNetPnlUsd, currency, usdToInrRate, hideBalances, {
              signed: true,
            })}
          </div>
          <div className="font-mono-num mt-1 text-[11px] text-slate-400">
            Prev:{' '}
            {formatMoney(prevStats.totalNetPnlUsd, currency, usdToInrRate, hideBalances, {
              signed: true,
            })}{' '}
            ({pnlDelta >= 0 ? '+' : ''}
            {formatMoney(pnlDelta, currency, usdToInrRate, hideBalances)})
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-[11px] text-slate-400 uppercase">Win Rate & Trades</div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-cyan-300">
            {currStats.winRatePct !== null ? `${currStats.winRatePct.toFixed(1)}%` : '—'}
          </div>
          <div className="font-mono-num mt-1 text-[11px] text-slate-400">
            {currStats.tradeCount} trades (Prev: {prevStats.tradeCount} trades)
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-[11px] text-slate-400 uppercase">Fees Paid</div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-rose-300">
            {formatMoney(currStats.totalFeesUsd, currency, usdToInrRate, hideBalances)}
          </div>
          <div className="font-mono-num mt-1 text-[11px] text-slate-400">
            Funding:{' '}
            {formatMoney(currStats.totalFundingUsd, currency, usdToInrRate, hideBalances, {
              signed: true,
            })}
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-[11px] text-slate-400 uppercase">Profit Factor</div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-violet-300">
            {currStats.profitFactor !== null ? currStats.profitFactor.toFixed(2) : '—'}
          </div>
          <div className="font-mono-num mt-1 text-[11px] text-slate-400">
            Prev PF:{' '}
            {prevStats.profitFactor !== null ? prevStats.profitFactor.toFixed(2) : '—'}
          </div>
        </GlassCard>
      </div>

      {/* Best / Worst + Observations + Notes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <GlassCard accent="emerald">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-300 uppercase">
              <TrendingUp className="h-4 w-4" />
              <span>Best Trade of the Month</span>
            </div>
            {currStats.bestTrade ? (
              <div className="mt-3 flex items-center justify-between">
                <div>
                  <div className="font-mono-num text-sm font-bold text-white">
                    {currStats.bestTrade.id} · {currStats.bestTrade.side.toUpperCase()}
                  </div>
                  <div className="text-xs text-slate-400">
                    {formatIstShortDate(currStats.bestTrade.exitTime)}
                    {currStats.bestTrade.leverage !== null
                      ? ` · ${currStats.bestTrade.leverage}x`
                      : ''}
                  </div>
                </div>
                <div className="font-mono-num text-lg font-bold text-emerald-300">
                  {formatMoney(
                    currStats.bestTrade.netPnlUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 text-xs text-slate-400">No trades this month.</div>
            )}
          </GlassCard>

          <GlassCard accent="rose">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-rose-300 uppercase">
              <TrendingDown className="h-4 w-4" />
              <span>Worst Trade of the Month</span>
            </div>
            {currStats.worstTrade ? (
              <div className="mt-3 flex items-center justify-between">
                <div>
                  <div className="font-mono-num text-sm font-bold text-white">
                    {currStats.worstTrade.id} · {currStats.worstTrade.side.toUpperCase()}
                  </div>
                  <div className="text-xs text-slate-400">
                    {formatIstShortDate(currStats.worstTrade.exitTime)}
                    {currStats.worstTrade.leverage !== null
                      ? ` · ${currStats.worstTrade.leverage}x`
                      : ''}
                  </div>
                </div>
                <div className="font-mono-num text-lg font-bold text-rose-300">
                  {formatMoney(
                    currStats.worstTrade.netPnlUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 text-xs text-slate-400">No trades this month.</div>
            )}
          </GlassCard>

          <GlassCard accent="violet">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-violet-300 uppercase">
              <Sparkles className="h-4 w-4" />
              <span>Data Observations</span>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-200">
              {observations.map((obs, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Award className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span>{obs}</span>
                </li>
              ))}
            </ul>
          </GlassCard>
        </div>

        <GlassCard accent="cyan" className="flex flex-col lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
              <FileText className="h-4 w-4" />
              <span>My Monthly Notes ({selectedMonth})</span>
            </div>
            {draftSavedFlash && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved locally
              </span>
            )}
          </div>

          <textarea
            value={monthlyNotes[selectedMonth] ?? ''}
            onChange={(e) => {
              saveMonthlyNote(selectedMonth, e.target.value);
              setDraftSavedFlash(true);
              window.setTimeout(() => setDraftSavedFlash(false), 1200);
            }}
            rows={11}
            placeholder="Write your honest monthly review: what worked, what broke discipline, and focus rules for next month..."
            className="w-full flex-1 resize-none rounded-xl border border-white/10 bg-slate-950/75 p-4 text-sm leading-relaxed text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-400/60"
          />
          <p className="mt-2 text-[11px] text-slate-400">
            Phase 1 saves notes in browser storage. Phase 4 persists directly into SQLite.
          </p>
        </GlassCard>
      </div>
    </div>
  );
}
