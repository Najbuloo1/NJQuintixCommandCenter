import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, EyeOff } from 'lucide-react';

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  accent?: 'cyan' | 'violet' | 'emerald' | 'rose' | 'none';
  editMode?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onHide?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  cardTitle?: string;
}

const ACCENT_LINE: Record<NonNullable<GlassCardProps['accent']>, string> = {
  cyan: 'from-cyan-400/60 via-cyan-400/10 to-transparent',
  violet: 'from-violet-400/60 via-violet-400/10 to-transparent',
  emerald: 'from-emerald-400/60 via-emerald-400/10 to-transparent',
  rose: 'from-rose-400/60 via-rose-400/10 to-transparent',
  none: 'from-transparent via-transparent to-transparent',
};

export function GlassCard({
  children,
  className = '',
  accent = 'none',
  editMode = false,
  onMoveUp,
  onMoveDown,
  onHide,
  canMoveUp = true,
  canMoveDown = true,
  cardTitle,
}: GlassCardProps) {
  return (
    <div
      className={`glass-card relative overflow-hidden rounded-2xl p-4 sm:p-5 ${
        editMode ? 'ring-1 ring-cyan-400/40' : ''
      } ${className}`}
    >
      {accent !== 'none' && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r ${ACCENT_LINE[accent]}`}
        />
      )}

      {editMode && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-cyan-500/25 bg-cyan-950/35 px-2.5 py-1.5 text-xs">
          <span className="truncate font-medium text-cyan-200">
            {cardTitle ?? 'Dashboard Card'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onMoveUp}
              disabled={!canMoveUp}
              title="Move card earlier"
              className="rounded-lg border border-white/10 bg-white/5 p-1 text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-200 disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={!canMoveDown}
              title="Move card later"
              className="rounded-lg border border-white/10 bg-white/5 p-1 text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-200 disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onHide}
              title="Hide card"
              className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1 text-rose-300 transition hover:bg-rose-500/20"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
