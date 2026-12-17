export function SkeletonCard({ rows = 3, className = '' }: { rows?: number; className?: string }) {
  return (
    <div className={`glass-card rounded-2xl p-4 sm:p-5 ${className}`}>
      <div className="animate-pulse space-y-3">
        <div className="flex items-center justify-between">
          <div className="h-3.5 w-32 rounded-full bg-slate-700/60" />
          <div className="h-5 w-16 rounded-full bg-cyan-500/15" />
        </div>
        <div className="h-8 w-44 rounded-lg bg-slate-700/50" />
        <div className="space-y-2 pt-2">
          {Array.from({ length: rows }).map((_, i) => (
            <div
              key={i}
              className="h-3 rounded-full bg-slate-800/80"
              style={{ width: `${88 - i * 14}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
