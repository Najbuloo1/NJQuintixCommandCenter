import { useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  Eye,
  EyeOff,
  FileBarChart2,
  LayoutDashboard,
  ListOrdered,
  Menu,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTerminal } from '../../context/terminalStore';
import type { ConnectionStatus, DateRangePreset, PageId } from '../../types/trading';
import { formatIstTimeOnly } from '../../utils/format';

interface NavItem {
  id: PageId;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'command-center', label: 'Command Center', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'trades', label: 'Trades', shortLabel: 'Trades', icon: ListOrdered },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3 },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: CalendarDays },
  { id: 'monthly-review', label: 'Monthly Review', shortLabel: 'Review', icon: FileBarChart2 },
  { id: 'journal', label: 'Journal', shortLabel: 'Journal', icon: BookOpen },
  { id: 'risk', label: 'Risk', shortLabel: 'Risk', icon: ShieldAlert },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const DATE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'Custom' },
];

const STATUS_STYLE: Record<
  ConnectionStatus,
  { label: string; dot: string; bg: string; text: string }
> = {
  live: {
    label: 'Live',
    dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]',
    bg: 'border-emerald-500/35 bg-emerald-500/10',
    text: 'text-emerald-200',
  },
  reconnecting: {
    label: 'Reconnecting',
    dot: 'bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(251,191,36,0.9)]',
    bg: 'border-amber-500/35 bg-amber-500/10',
    text: 'text-amber-200',
  },
  offline: {
    label: 'Offline',
    dot: 'bg-rose-400',
    bg: 'border-rose-500/35 bg-rose-500/10',
    text: 'text-rose-200',
  },
};

export function TerminalShell({ children }: { children: ReactNode }) {
  const {
    activePage,
    setActivePage,
    currency,
    setCurrency,
    hideBalances,
    toggleHideBalances,
    dateRange,
    setDateRange,
    connectionStatus,
    lastUpdatedIso,
    lastError,
    authBlocked,
    hasCredentials,
    syncingNow,
    triggerSyncNow,
    ticker,
    usdToInrRate,
    inrRateMode,
  } = useTerminal();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const statusMeta = STATUS_STYLE[connectionStatus];
  const currentNav = NAV_ITEMS.find((n) => n.id === activePage);

  return (
    <div className="terminal-backdrop min-h-screen text-slate-100">
      {/* Desktop Sidebar (1024px+) */}
      <aside className="glass-bar fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/20 to-violet-500/25 shadow-[0_0_20px_rgba(34,211,238,0.18)]">
            <span className="font-mono-num text-lg font-bold text-cyan-300">₿</span>
          </div>
          <div className="min-w-0">
            <div className="font-display truncate text-base font-bold tracking-tight text-white">
              BTC Command Center
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              <span>Delta India · Read-Only</span>
            </div>
          </div>
        </div>

        {/* Live BTC Mini Strip */}
        <div className="mx-4 mt-4 rounded-xl border border-white/10 bg-slate-950/60 p-3">
          {ticker ? (
            <>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-mono-num font-medium text-cyan-300">
                  {ticker.symbol} MARK
                </span>
                <span
                  className={`font-mono-num ${
                    ticker.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {ticker.change24hPct >= 0 ? '+' : ''}
                  {ticker.change24hPct.toFixed(2)}%
                </span>
              </div>
              <div className="font-mono-num mt-1 text-lg font-bold text-white">
                ${ticker.markPrice.toLocaleString('en-US', { minimumFractionDigits: 1 })}
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                <span>Spot ${ticker.spotPrice.toLocaleString('en-US')}</span>
                <span>Fund {ticker.fundingRatePct.toFixed(4)}%</span>
              </div>
            </>
          ) : (
            <div className="text-[11px] text-slate-400">
              Awaiting live ticker feed from Delta India...
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all ${
                  active
                    ? 'border border-cyan-400/35 bg-gradient-to-r from-cyan-500/18 via-violet-500/12 to-transparent text-white shadow-[0_0_20px_rgba(34,211,238,0.12)]'
                    : 'border border-transparent text-slate-400 hover:border-white/10 hover:bg-white/5 hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    active
                      ? 'text-cyan-300'
                      : 'text-slate-500 group-hover:text-cyan-300'
                  }`}
                />
                <span>{item.label}</span>
                {active && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Read-Only Safety Footer */}
        <div className="border-t border-white/10 p-4 text-[11px] text-slate-400">
          <div className="flex items-center gap-2 text-emerald-300/90">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="font-medium">GET-Only Read Terminal</span>
          </div>
          <p className="mt-1 leading-relaxed text-slate-500">
            Zero order, leverage, or withdrawal capabilities. Localhost only.
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen flex-col pb-24 lg:pl-64 lg:pb-6">
        {/* Top Command Bar */}
        <header className="glass-bar sticky top-0 z-20 border-b px-3 py-2 sm:px-6 sm:py-2.5">
          {/* Error / Auth Refusal / Stale Data Alert Banner */}
          {(lastError || !hasCredentials) && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/12 px-2.5 py-1.5 text-[11px] text-rose-100 sm:px-3 sm:py-2 sm:text-xs">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400 sm:h-4 sm:w-4" />
                <div className="min-w-0 break-words">
                  <span className="font-semibold text-rose-200">
                    {authBlocked
                      ? 'Read-Only API Refused (Stopped): '
                      : !hasCredentials
                        ? 'Credentials Missing: '
                        : 'Sync Notice: '}
                  </span>
                  <span>
                    {lastError?.message ??
                      'Add Read Data DELTA_API_KEY & DELTA_API_SECRET to backend/.env and tap Sync.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void triggerSyncNow()}
                disabled={syncingNow}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-rose-300/35 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncingNow ? 'animate-spin' : ''}`} />
                <span>{syncingNow ? 'Syncing' : 'Retry'}</span>
              </button>
            </div>
          )}

          {connectionStatus !== 'live' && !lastError && (
            <div className="mb-2 flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200 sm:px-3 sm:py-1.5 sm:text-xs">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Stream is <strong>{statusMeta.label}</strong> — cached values shown until reconnected.
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {/* Mobile/Tablet Menu + Page Title */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 active:scale-95 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display truncate text-base font-bold text-white sm:text-xl">
                    {currentNav?.label ?? 'BTC Command Center'}
                  </h1>
                  <span className="hidden rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-300 sm:inline-flex">
                    READ-ONLY
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 sm:text-[11px]">
                  <Activity className="h-3 w-3 shrink-0 text-cyan-400" />
                  <span className="font-mono-num truncate">
                    {lastUpdatedIso ? formatIstTimeOnly(lastUpdatedIso) : 'Not synced'}
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Right Controls for Phone / Tablet / Desktop */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Connection Status Pill */}
              <div
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2 text-[11px] font-medium sm:h-auto sm:px-2.5 sm:py-1.5 sm:text-xs ${statusMeta.bg} ${statusMeta.text}`}
                title="Live connection state"
              >
                <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
                <Radio className="hidden h-3 w-3 opacity-75 sm:inline" />
                <span className="hidden sm:inline">{statusMeta.label}</span>
              </div>

              {/* Manual Sync Button */}
              <button
                type="button"
                onClick={() => void triggerSyncNow()}
                disabled={syncingNow}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:text-white active:scale-95 disabled:opacity-50 sm:h-auto sm:py-1.5"
                title="Sync Delta Exchange India now"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin text-cyan-300' : ''}`}
                />
                <span className="hidden md:inline">{syncingNow ? 'Syncing' : 'Sync'}</span>
              </button>

              {/* Currency Toggle */}
              <div
                className="inline-flex h-9 items-center rounded-xl border border-white/10 bg-slate-950/70 p-0.5 text-[11px] sm:h-auto sm:text-xs"
                title={`1 USD = ₹${usdToInrRate.toFixed(2)} (${
                  inrRateMode === 'live_fx' ? 'Live Market FX' : 'Delta Fixed Rate'
                })`}
              >
                {(['USD', 'INR'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCurrency(mode)}
                    className={`font-mono-num rounded-lg px-2 py-1 font-semibold transition sm:px-2.5 ${
                      currency === mode
                        ? 'bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode === 'USD' ? (
                      '$'
                    ) : (
                      <span>
                        ₹<span className="hidden md:inline"> ({usdToInrRate.toFixed(2)})</span>
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Hide Balances Toggle */}
              <button
                type="button"
                onClick={toggleHideBalances}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition active:scale-95 sm:h-auto sm:py-1.5 ${
                  hideBalances
                    ? 'border-violet-400/45 bg-violet-500/20 text-violet-200'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/35 hover:text-white'
                }`}
                title="Mask wallet balances & P&L figures"
                aria-label="Toggle hide balances"
              >
                {hideBalances ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">
                  {hideBalances ? 'Hidden' : 'Hide'}
                </span>
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Live BTC Ticker Ribbon */}
          {ticker && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-slate-950/65 px-3 py-1.5 text-[11px] lg:hidden">
              <div className="flex items-center gap-2">
                <span className="font-mono-num font-semibold text-cyan-300">
                  {ticker.symbol}
                </span>
                <span className="font-mono-num font-bold text-white">
                  ${ticker.markPrice.toLocaleString('en-US', { minimumFractionDigits: 1 })}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-mono-num font-semibold ${
                    ticker.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {ticker.change24hPct >= 0 ? '+' : ''}
                  {ticker.change24hPct.toFixed(2)}%
                </span>
                <span className="font-mono-num hidden text-slate-400 sm:inline">
                  1$ = ₹{usdToInrRate.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {/* Global Date Range Filter Strip (horizontally scrollable on small phones) */}
          <div className="mt-2 flex flex-col gap-2 border-t border-white/5 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              <span className="mr-1 hidden shrink-0 text-[11px] font-medium tracking-wider text-slate-400 uppercase sm:inline">
                Range (IST):
              </span>
              {DATE_PRESETS.map((preset) => {
                const active = dateRange.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDateRange({
                        ...dateRange,
                        preset: preset.id,
                      })
                    }
                    className={`font-mono-num min-h-[34px] shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-95 ${
                      active
                        ? 'border-cyan-400/45 bg-cyan-500/18 text-cyan-200'
                        : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {dateRange.preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={dateRange.customStart ?? ''}
                  onChange={(e) =>
                    setDateRange({
                      ...dateRange,
                      preset: 'custom',
                      customStart: e.target.value,
                    })
                  }
                  className="font-mono-num min-h-[36px] flex-1 rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-cyan-400 sm:flex-initial"
                />
                <span className="text-slate-500">to</span>
                <input
                  type="date"
                  value={dateRange.customEnd ?? ''}
                  onChange={(e) =>
                    setDateRange({
                      ...dateRange,
                      preset: 'custom',
                      customEnd: e.target.value,
                    })
                  }
                  className="font-mono-num min-h-[36px] flex-1 rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-cyan-400 sm:flex-initial"
                />
              </div>
            )}
          </div>
        </header>

        {/* Main Content Area */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-3 sm:px-5 sm:py-5 lg:px-6 lg:py-6">
          {children}
        </main>
      </div>

      {/* Mobile & Tablet Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="glass-bar relative flex h-full w-72 max-w-[82vw] flex-col border-r p-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 font-mono-num font-bold text-cyan-300">
                  ₿
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-white">
                    BTC Command Center
                  </div>
                  <div className="text-[10px] text-emerald-300">
                    Delta India · Read-Only
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {ticker && (
              <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-xs">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="font-mono-num text-cyan-300">{ticker.symbol}</span>
                  <span className="font-mono-num text-slate-300">
                    1$ = ₹{usdToInrRate.toFixed(2)}
                  </span>
                </div>
                <div className="font-mono-num mt-1 text-base font-bold text-white">
                  ${ticker.markPrice.toLocaleString('en-US', { minimumFractionDigits: 1 })}
                </div>
              </div>
            )}

            <nav className="mt-4 flex-1 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActivePage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? 'border border-cyan-400/35 bg-cyan-500/15 text-cyan-100'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-white/10 pt-3 text-[11px] text-slate-400">
              <div className="flex items-center gap-1.5 text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>GET-Only Read Terminal</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile & Tablet Bottom Navigation Bar (safe-area aware) */}
      <nav className="glass-bar fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:hidden">
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              className={`relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition active:scale-95 sm:text-[11px] ${
                active ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <span className="absolute top-0 h-[2px] w-7 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
              )}
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium text-slate-400 transition hover:text-slate-200 active:scale-95 sm:text-[11px]"
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
