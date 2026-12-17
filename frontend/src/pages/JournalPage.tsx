import { useMemo, useState } from 'react';
import { BookOpen, Check, Plus, Star } from 'lucide-react';
import { GlassCard } from '../components/ui/GlassCard';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { useTerminal } from '../context/terminalStore';
import { formatIstDateTime, formatMoney } from '../utils/format';

const PRESET_TAGS = [
  'Liquidity Sweep',
  'Breakout Retest',
  'VWAP Rejection',
  'Trend Continuation',
  'Mean Reversion',
  'A+ Setup',
  'Scalp',
];

const PRESET_MISTAKES = [
  'Early Entry',
  'FOMO',
  'Revenge Trade',
  'Oversized',
  'Moved Stop Loss',
  'Chased Breakout',
  'Faded Strong Trend',
];

export function JournalPage() {
  const {
    filteredTrades,
    currency,
    usdToInrRate,
    hideBalances,
    saveJournalEntry,
    skeletonPreview,
  } = useTerminal();

  const [selectedId, setSelectedId] = useState<string>(
    () => filteredTrades[0]?.id ?? '',
  );
  const [customTag, setCustomTag] = useState('');

  const selectedTrade =
    filteredTrades.find((t) => t.id === selectedId) ?? filteredTrades[0] ?? null;

  const disciplineCorrelation = useMemo(() => {
    const high = filteredTrades.filter((t) => (t.journal?.disciplineScore ?? 0) >= 4);
    const low = filteredTrades.filter(
      (t) => t.journal?.disciplineScore && t.journal.disciplineScore <= 2,
    );
    const highNet = high.reduce((s, t) => s + t.netPnlUsd, 0);
    const lowNet = low.reduce((s, t) => s + t.netPnlUsd, 0);
    return { highCount: high.length, highNet, lowCount: low.length, lowNet };
  }, [filteredTrades]);

  if (skeletonPreview) {
    return <SkeletonCard rows={8} />;
  }

  const updateCurrentJournal = (
    patch: Partial<{
      notes: string;
      tags: string[];
      mistakes: string[];
      disciplineScore: 1 | 2 | 3 | 4 | 5;
    }>,
  ) => {
    if (!selectedTrade) return;
    const base = selectedTrade.journal ?? {
      tradeId: selectedTrade.id,
      notes: '',
      tags: [],
      mistakes: [],
      disciplineScore: 4 as const,
      updatedAt: new Date().toISOString(),
    };
    saveJournalEntry({
      ...base,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleItem = (list: string[], value: string) =>
    list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

  return (
    <div className="space-y-4">
      {/* Discipline Correlation Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <GlassCard accent="emerald">
          <div className="text-[11px] tracking-wider text-slate-400 uppercase">
            High Discipline Trades (Score 4–5)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono-num text-xl font-bold text-emerald-300">
              {formatMoney(
                disciplineCorrelation.highNet,
                currency,
                usdToInrRate,
                hideBalances,
                { signed: true },
              )}
            </span>
            <span className="font-mono-num text-xs text-slate-400">
              {disciplineCorrelation.highCount} trades
            </span>
          </div>
        </GlassCard>

        <GlassCard accent="rose">
          <div className="text-[11px] tracking-wider text-slate-400 uppercase">
            Low Discipline Trades (Score 1–2)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono-num text-xl font-bold text-rose-300">
              {formatMoney(
                disciplineCorrelation.lowNet,
                currency,
                usdToInrRate,
                hideBalances,
                { signed: true },
              )}
            </span>
            <span className="font-mono-num text-xs text-slate-400">
              {disciplineCorrelation.lowCount} trades
            </span>
          </div>
        </GlassCard>
      </div>

      {/* Split Journal Workspace */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        {/* Trade Selector List */}
        <GlassCard className="md:col-span-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
            <BookOpen className="h-4 w-4 text-cyan-400" />
            <span>Select Trade to Journal</span>
          </div>

          <div className="max-h-56 space-y-2 overflow-y-auto pr-1 md:max-h-[520px]">
            {filteredTrades.map((t) => {
              const active = selectedTrade?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-cyan-400/50 bg-cyan-500/12'
                      : 'border-white/8 bg-white/[0.02] hover:border-white/20'
                  }`}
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
                        {t.side}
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
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate">
                      {t.journal?.tags.slice(0, 2).join(' · ') || 'Untagged'}
                    </span>
                    <span className="font-mono-num text-amber-300">
                      ★ {t.journal?.disciplineScore ?? '—'}/5
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </GlassCard>

        {/* Journal Editor */}
        <GlassCard accent="violet" className="md:col-span-7">
          {!selectedTrade ? (
            <div className="py-16 text-center text-sm text-slate-400">
              No trades in active filter to journal.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-cyan-300">
                      {selectedTrade.id}
                    </span>
                    <span className="text-sm font-semibold text-white">
                      {selectedTrade.symbol} {selectedTrade.side.toUpperCase()}
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] text-slate-400">
                    {formatIstDateTime(selectedTrade.exitTime)}
                  </div>
                </div>
                <div
                  className={`font-mono-num text-lg font-bold ${
                    selectedTrade.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {formatMoney(
                    selectedTrade.netPnlUsd,
                    currency,
                    usdToInrRate,
                    hideBalances,
                    { signed: true },
                  )}
                </div>
              </div>

              {/* Discipline Score 1-5 */}
              <div>
                <div className="mb-2 text-xs font-medium text-slate-300">
                  Discipline Score (1 = Impulsive, 5 = Textbook Execution)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {([1, 2, 3, 4, 5] as const).map((score) => {
                    const active = (selectedTrade.journal?.disciplineScore ?? 0) >= score;
                    return (
                      <button
                        key={score}
                        type="button"
                        onClick={() => updateCurrentJournal({ disciplineScore: score })}
                        className={`flex min-h-[40px] min-w-[48px] items-center justify-center gap-1 rounded-xl border px-3 py-1.5 font-mono-num text-xs font-bold transition active:scale-95 ${
                          active
                            ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            active ? 'fill-amber-300 text-amber-300' : ''
                          }`}
                        />
                        <span>{score}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Setup Tags */}
              <div>
                <div className="mb-2 text-xs font-medium text-slate-300">Setup Tags</div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Set([
                      ...PRESET_TAGS,
                      ...(selectedTrade.journal?.tags ?? []),
                    ]),
                  ).map((tag) => {
                    const active = selectedTrade.journal?.tags.includes(tag) ?? false;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          updateCurrentJournal({
                            tags: toggleItem(selectedTrade.journal?.tags ?? [], tag),
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${
                          active
                            ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        <span>{tag}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={customTag}
                    onChange={(e) => setCustomTag(e.target.value)}
                    placeholder="Add custom tag..."
                    className="rounded-lg border border-white/10 bg-slate-950/70 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = customTag.trim();
                      if (!trimmed) return;
                      updateCurrentJournal({
                        tags: Array.from(
                          new Set([...(selectedTrade.journal?.tags ?? []), trimmed]),
                        ),
                      });
                      setCustomTag('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-xs text-cyan-200"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              {/* Mistakes */}
              <div>
                <div className="mb-2 text-xs font-medium text-slate-300">
                  Mistakes / Deviations
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_MISTAKES.map((m) => {
                    const active = selectedTrade.journal?.mistakes.includes(m) ?? false;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          updateCurrentJournal({
                            mistakes: toggleItem(selectedTrade.journal?.mistakes ?? [], m),
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                          active
                            ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notes */}
              <div>
                <div className="mb-2 text-xs font-medium text-slate-300">Trade Notes</div>
                <textarea
                  rows={5}
                  value={selectedTrade.journal?.notes ?? ''}
                  onChange={(e) => updateCurrentJournal({ notes: e.target.value })}
                  placeholder="Why did I enter? Was invalidation clear? How did I manage risk?"
                  className="w-full rounded-xl border border-white/10 bg-slate-950/75 p-3 text-xs leading-relaxed text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-400/60"
                />
              </div>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
