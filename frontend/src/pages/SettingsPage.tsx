import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { GlassCard } from '../components/ui/GlassCard';
import { useTerminal } from '../context/terminalStore';
import { formatIstDateTime } from '../utils/format';

export function SettingsPage() {
  const {
    exchangeName,
    primarySymbol,
    usdToInrRate,
    inrRateMode,
    liveFxRate,
    liveFxUpdatedAt,
    deltaPlatformInrRate,
    setInrRateMode,
    currency,
    setCurrency,
    connectionStatus,
    hasCredentials,
    authBlocked,
    privateWsAuthenticated,
    lastError,
    lastSyncIso,
    lastUpdatedIso,
    syncingNow,
    triggerSyncNow,
    skeletonPreview,
    setSkeletonPreview,
    walletTransactions,
    hideBalances,
  } = useTerminal();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <GlassCard accent="cyan" className="lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-300 uppercase">
              <Radio className="h-4 w-4" />
              <span>Connection & Sync Status</span>
            </div>
            <button
              type="button"
              onClick={() => void triggerSyncNow()}
              disabled={syncingNow}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
              <span>{syncingNow ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <span className="text-slate-400">Exchange & Primary Contract</span>
              <span className="font-semibold text-white">
                {exchangeName} ({primarySymbol ?? 'Discovering...'})
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <span className="text-slate-400">API Base URL</span>
              <span className="font-mono-num text-cyan-300">
                https://api.india.delta.exchange
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <span className="text-slate-400">Stream Status / Private WS</span>
              <span className="font-mono-num text-slate-200">
                {connectionStatus.toUpperCase()} ·{' '}
                {privateWsAuthenticated ? 'Private Auth OK' : 'Polling / Public'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <span className="text-slate-400">Credentials in backend/.env</span>
              <span
                className={`font-mono-num font-semibold ${
                  hasCredentials ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {hasCredentials ? 'Configured' : 'Missing'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <span className="text-slate-400">Last Full Sync (IST)</span>
              <span className="font-mono-num text-slate-200">
                {lastSyncIso ? formatIstDateTime(lastSyncIso) : 'Not synced yet'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <span className="text-slate-400">Last Live Tick (IST)</span>
              <span className="font-mono-num text-slate-200">
                {lastUpdatedIso ? formatIstDateTime(lastUpdatedIso) : '—'}
              </span>
            </div>
          </div>

          {lastError && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>
                  {authBlocked ? 'Endpoint Refused Read-Data Key' : 'Latest Error'}
                </span>
              </div>
              <p className="mt-1 font-mono-num text-[11px] leading-relaxed">
                {lastError.message}
              </p>
            </div>
          )}

          <div className="mt-4">
            <button
              type="button"
              onClick={() => setSkeletonPreview(!skeletonPreview)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition ${
                skeletonPreview
                  ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:border-violet-400/40'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>
                {skeletonPreview ? 'Exit Skeleton Preview' : 'Preview Loading Skeletons'}
              </span>
            </button>
          </div>
        </GlassCard>

        {/* Display & Currency + Read-Only Security */}
        <GlassCard accent="violet" className="lg:col-span-6">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-violet-300 uppercase">
            <ShieldCheck className="h-4 w-4" />
            <span>Display & Read-Only Security</span>
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <div>
                <div className="font-medium text-slate-200">Display Currency</div>
                <div className="text-[11px] text-slate-400">
                  Active rate: 1 USD = ₹{usdToInrRate.toFixed(2)} (
                  {inrRateMode === 'live_fx' ? 'Live Market FX' : 'Delta Platform Fixed'})
                </div>
              </div>
              <div className="inline-flex rounded-xl border border-white/10 bg-slate-900 p-0.5">
                {(['USD', 'INR'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCurrency(mode)}
                    className={`font-mono-num rounded-lg px-3 py-1 text-xs font-semibold ${
                      currency === mode
                        ? 'bg-cyan-500/25 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/8 bg-slate-950/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-200">USD → INR Rate Source</div>
                  <div className="text-[11px] text-slate-400">
                    Live FX:{' '}
                    {liveFxRate ? `₹${liveFxRate.toFixed(2)}` : 'Unavailable'} · Delta
                    India fixed: ₹{deltaPlatformInrRate}
                  </div>
                </div>
                <div className="inline-flex rounded-xl border border-white/10 bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => setInrRateMode('live_fx')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      inrRateMode === 'live_fx'
                        ? 'bg-cyan-500/25 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Live Market FX
                  </button>
                  <button
                    type="button"
                    onClick={() => setInrRateMode('delta_fixed')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      inrRateMode === 'delta_fixed'
                        ? 'bg-violet-500/25 text-violet-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Delta Fixed (₹{deltaPlatformInrRate})
                  </button>
                </div>
              </div>
              {liveFxUpdatedAt && (
                <div className="font-mono-num mt-1.5 text-[10px] text-slate-500">
                  Live FX updated (open.er-api.com): {liveFxUpdatedAt}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <Lock className="h-4 w-4" />
                <span>Strict Read-Only Architecture</span>
              </div>
              <ul className="mt-2 space-y-1.5 text-[11px] text-slate-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Only GET requests are sent to Delta Exchange India.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>API key & secret reside solely in gitignored backend/.env.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Runs strictly on localhost (127.0.0.1); never requests Trading permissions.</span>
                </li>
              </ul>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Data Tools: CSV Import & SQLite Backup (wired in Phase 5) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
              <Upload className="h-4 w-4 text-cyan-400" />
              <span>CSV Import (Older History)</span>
            </div>
            <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-400">
              Activates in Phase 5
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Import exported Delta Exchange CSV trade/fill logs for periods older than API retention.
          </p>
          <div className="mt-3 rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 p-5 text-center text-xs text-slate-400">
            CSV upload importer will be enabled in Phase 5.
          </div>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
              <Database className="h-4 w-4 text-violet-400" />
              <span>Wallet Ledger & SQLite Backup</span>
            </div>
            <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-400">
              {walletTransactions.length} synced txns
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Recent wallet transactions synced from Delta (deposits & withdrawals excluded from P&L):
          </p>
          {walletTransactions.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-slate-700/70 py-5 text-center text-xs text-slate-400">
              No wallet transactions synced yet.
            </div>
          ) : (
            <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
              {walletTransactions.slice(0, 12).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between rounded-lg border border-white/5 bg-slate-950/60 px-3 py-1.5"
                >
                  <span className="font-mono-num text-slate-300">
                    {tx.transactionType.toUpperCase()} · {tx.id}
                  </span>
                  <span className="font-mono-num text-slate-200">
                    {hideBalances ? '••••' : `${tx.amountUsd.toFixed(4)} ${tx.assetSymbol}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
