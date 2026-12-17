import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  WS_STREAM_URL,
  fetchSnapshot,
  saveJournalRemote,
  saveMonthlyNoteRemote,
  savePreferenceRemote,
  triggerManualSync,
} from '../api/backendClient';
import type {
  BackendErrorInfo,
  BtcTicker,
  CandleBar,
  ConnectionStatus,
  CurrencyMode,
  DashboardCardId,
  DashboardLayoutItem,
  DateRangeFilter,
  EquityPoint,
  InrRateMode,
  JournalEntry,
  OpenPosition,
  PageId,
  TradeRecord,
  WalletBalance,
  WalletTransaction,
} from '../types/trading';
import { filterEquityByDateRange, filterTradesByDateRange } from '../utils/analytics';
import { DEFAULT_DASHBOARD_LAYOUT } from './dashboardCatalog';
import { TerminalContext, type TerminalContextValue } from './terminalStore';

const STORAGE_KEYS = {
  currency: 'btc_cc_currency_v1',
  hideBalances: 'btc_cc_hide_balances_v1',
  layout: 'btc_cc_dashboard_layout_v1',
};

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function TerminalProvider({ children }: { children: ReactNode }) {
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [syncingNow, setSyncingNow] = useState(false);
  const [backendReachable, setBackendReachable] = useState(true);

  const [activePage, setActivePage] = useState<PageId>('command-center');
  const [currency, setCurrencyState] = useState<CurrencyMode>(() =>
    loadStoredJson<CurrencyMode>(STORAGE_KEYS.currency, 'USD'),
  );
  const [hideBalances, setHideBalances] = useState<boolean>(() =>
    loadStoredJson<boolean>(STORAGE_KEYS.hideBalances, false),
  );
  const [dateRange, setDateRange] = useState<DateRangeFilter>({ preset: 'all' });

  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('reconnecting');
  const [exchangeName, setExchangeName] = useState('Delta Exchange India');
  const [primarySymbol, setPrimarySymbol] = useState<string | null>(null);
  const [hasCredentials, setHasCredentials] = useState(false);
  const [authBlocked, setAuthBlocked] = useState(false);
  const [privateWsAuthenticated, setPrivateWsAuthenticated] = useState(false);
  const [lastError, setLastError] = useState<BackendErrorInfo | null>(null);
  const [lastUpdatedIso, setLastUpdatedIso] = useState<string | null>(null);
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null);
  const [usdToInrRate, setUsdToInrRate] = useState(85);
  const [inrRateMode, setInrRateModeState] = useState<InrRateMode>('live_fx');
  const [liveFxRate, setLiveFxRate] = useState<number | null>(null);
  const [liveFxUpdatedAt, setLiveFxUpdatedAt] = useState<string | null>(null);
  const [deltaPlatformInrRate, setDeltaPlatformInrRate] = useState(85);
  const [startingCapitalUsd, setStartingCapitalUsd] = useState(0);

  const [skeletonPreview, setSkeletonPreview] = useState(false);
  const [selectedTradeForInspector, setSelectedTradeForInspector] =
    useState<TradeRecord | null>(null);

  const [ticker, setTicker] = useState<BtcTicker | null>(null);
  const [walletBalances, setWalletBalances] = useState<WalletBalance[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [rawPositions, setRawPositions] = useState<OpenPosition[]>([]);
  const [allTrades, setAllTrades] = useState<TradeRecord[]>([]);
  const [candles, setCandles] = useState<CandleBar[]>([]);
  const [allEquityCurve, setAllEquityCurve] = useState<EquityPoint[]>([]);
  const [monthlyNotes, setMonthlyNotes] = useState<Record<string, string>>({});

  const [layout, setLayout] = useState<DashboardLayoutItem[]>(() => {
    const saved = loadStoredJson<DashboardLayoutItem[]>(
      STORAGE_KEYS.layout,
      DEFAULT_DASHBOARD_LAYOUT,
    );
    const known = new Set(saved.map((item) => item.id));
    const merged = [...saved];
    for (const def of DEFAULT_DASHBOARD_LAYOUT) {
      if (!known.has(def.id)) merged.push(def);
    }
    return merged;
  });

  const applySnapshot = useCallback(
    (snap: Awaited<ReturnType<typeof fetchSnapshot>>) => {
      setBackendReachable(true);
      setConnectionStatus(snap.status.connectionStatus);
      setExchangeName(snap.status.exchangeName);
      setHasCredentials(snap.status.hasCredentials);
      setAuthBlocked(snap.status.authBlocked);
      setPrivateWsAuthenticated(snap.status.privateWsAuthenticated);
      setLastError(snap.status.lastError);
      setLastSyncIso(snap.status.lastSyncIso);
      setLastUpdatedIso(snap.status.lastLiveUpdateIso ?? snap.status.lastSyncIso);
      setUsdToInrRate(snap.status.usdToInrRate);
      setInrRateModeState(snap.status.inrRateMode ?? 'live_fx');
      setLiveFxRate(snap.status.liveFxRate ?? null);
      setLiveFxUpdatedAt(snap.status.liveFxUpdatedAt ?? null);
      setDeltaPlatformInrRate(snap.status.deltaPlatformInrRate ?? 85);

      setPrimarySymbol(snap.primarySymbol);
      setStartingCapitalUsd(snap.startingCapitalUsd);
      setTicker(snap.ticker);
      setWalletBalances(snap.walletBalances);
      setWalletTransactions(snap.walletTransactions);
      setRawPositions(snap.positions);
      setAllTrades(snap.trades);
      setCandles(snap.candles);
      setAllEquityCurve(snap.equityCurve);
      setMonthlyNotes(snap.monthlyNotes);

      const savedLayout = snap.preferences?.dashboard_layout;
      if (Array.isArray(savedLayout) && savedLayout.length > 0) {
        const typed = savedLayout as DashboardLayoutItem[];
        const known = new Set(typed.map((item) => item.id));
        const merged = [...typed];
        for (const def of DEFAULT_DASHBOARD_LAYOUT) {
          if (!known.has(def.id)) merged.push(def);
        }
        setLayout(merged);
      }
    },
    [],
  );

  const loadSnapshotSafe = useCallback(async () => {
    try {
      const snap = await fetchSnapshot();
      applySnapshot(snap);
    } catch (err) {
      setBackendReachable(false);
      setConnectionStatus('offline');
      setLastError({
        message:
          err instanceof Error
            ? `Cannot reach local FastAPI backend (http://127.0.0.1:8000): ${err.message}`
            : 'Cannot reach local FastAPI backend.',
        endpoint: '/api/snapshot',
      });
    } finally {
      setLoadingInitial(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    let mounted = true;
    fetchSnapshot()
      .then((snap) => {
        if (mounted) applySnapshot(snap);
      })
      .catch((err) => {
        if (!mounted) return;
        setBackendReachable(false);
        setConnectionStatus('offline');
        setLastError({
          message:
            err instanceof Error
              ? `Cannot reach local FastAPI backend (http://127.0.0.1:8000): ${err.message}`
              : 'Cannot reach local FastAPI backend.',
          endpoint: '/api/snapshot',
        });
      })
      .finally(() => {
        if (mounted) setLoadingInitial(false);
      });
    return () => {
      mounted = false;
    };
  }, [applySnapshot]);

  // Real-time WebSocket stream to FastAPI backend with automatic reconnect
  const reconnectTimerRef = useRef<number | null>(null);
  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      ws = new WebSocket(WS_STREAM_URL);

      ws.onopen = () => {
        attempt = 0;
        setBackendReachable(true);
        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            payload: Record<string, unknown>;
          };

          if (msg.type === 'status') {
            const st = msg.payload;
            setConnectionStatus((st.connectionStatus as ConnectionStatus) ?? 'reconnecting');
            setHasCredentials(Boolean(st.hasCredentials));
            setAuthBlocked(Boolean(st.authBlocked));
            setPrivateWsAuthenticated(Boolean(st.privateWsAuthenticated));
            setLastError((st.lastError as BackendErrorInfo | null) ?? null);
            setLastSyncIso((st.lastSyncIso as string | null) ?? null);
            if (typeof st.usdToInrRate === 'number') {
              setUsdToInrRate(st.usdToInrRate);
            }
            if (st.inrRateMode === 'live_fx' || st.inrRateMode === 'delta_fixed') {
              setInrRateModeState(st.inrRateMode);
            }
            if (typeof st.liveFxRate === 'number' || st.liveFxRate === null) {
              setLiveFxRate((st.liveFxRate as number | null) ?? null);
            }
            if (typeof st.liveFxUpdatedAt === 'string' || st.liveFxUpdatedAt === null) {
              setLiveFxUpdatedAt((st.liveFxUpdatedAt as string | null) ?? null);
            }
            if (typeof st.deltaPlatformInrRate === 'number') {
              setDeltaPlatformInrRate(st.deltaPlatformInrRate);
            }
            if (st.lastLiveUpdateIso) {
              setLastUpdatedIso(st.lastLiveUpdateIso as string);
            }
            return;
          }

          if (msg.type === 'ticker') {
            const p = msg.payload;
            setTicker((prev) => {
              const base: BtcTicker = prev ?? {
                symbol: String(p.symbol ?? ''),
                markPrice: 0,
                spotPrice: 0,
                lastPrice: 0,
                change24hPct: 0,
                high24h: 0,
                low24h: 0,
                volume24hUsd: 0,
                fundingRatePct: 0,
                openInterestUsd: 0,
                contractValue: 0,
                contractUnitCurrency: '',
              };
              return {
                ...base,
                symbol: String(p.symbol ?? base.symbol),
                markPrice:
                  typeof p.markPrice === 'number' ? p.markPrice : base.markPrice,
                spotPrice:
                  typeof p.spotPrice === 'number' ? p.spotPrice : base.spotPrice,
                lastPrice:
                  typeof p.lastPrice === 'number' ? p.lastPrice : base.lastPrice,
                high24h: typeof p.high24h === 'number' ? p.high24h : base.high24h,
                low24h: typeof p.low24h === 'number' ? p.low24h : base.low24h,
                volume24hUsd:
                  typeof p.volume24h === 'number' ? p.volume24h : base.volume24hUsd,
                openInterestUsd:
                  typeof p.openInterest === 'number'
                    ? p.openInterest
                    : base.openInterestUsd,
                fundingRatePct:
                  typeof p.fundingRatePct === 'number'
                    ? p.fundingRatePct
                    : base.fundingRatePct,
                change24hPct:
                  typeof p.change24hPct === 'number'
                    ? p.change24hPct
                    : base.change24hPct,
              };
            });
            if (typeof p.updatedAt === 'string') {
              setLastUpdatedIso(p.updatedAt);
            }
            return;
          }

          if (
            msg.type === 'sync_completed' ||
            msg.type === 'account_refresh' ||
            msg.type === 'account_event'
          ) {
            void loadSnapshotSafe();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!active) return;
        // Never display stale data as live
        setBackendReachable(false);
        setConnectionStatus(attempt >= 2 ? 'offline' : 'reconnecting');
        const delayMs = Math.min(15000, 1500 * 2 ** attempt);
        attempt += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      active = false;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      ws?.close();
    };
  }, [loadSnapshotSafe]);

  const triggerSyncNow = useCallback(async () => {
    setSyncingNow(true);
    try {
      const res = await triggerManualSync();
      applySnapshot(res.snapshot);
    } catch (err) {
      setBackendReachable(false);
      setConnectionStatus('offline');
      setLastError({
        message: err instanceof Error ? err.message : 'Manual sync failed',
        endpoint: '/api/sync',
      });
    } finally {
      setSyncingNow(false);
    }
  }, [applySnapshot]);

  const setCurrency = useCallback((c: CurrencyMode) => {
    setCurrencyState(c);
    try {
      localStorage.setItem(STORAGE_KEYS.currency, JSON.stringify(c));
    } catch {
      // ignore
    }
  }, []);

  const setInrRateMode = useCallback(
    (mode: InrRateMode) => {
      setInrRateModeState(mode);
      if (mode === 'live_fx' && liveFxRate) {
        setUsdToInrRate(liveFxRate);
      } else if (mode === 'delta_fixed') {
        setUsdToInrRate(deltaPlatformInrRate);
      }
      void savePreferenceRemote('inr_rate_mode', mode).catch(() => {});
    },
    [liveFxRate, deltaPlatformInrRate],
  );

  const toggleHideBalances = useCallback(() => {
    setHideBalances((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEYS.hideBalances, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const persistLayout = useCallback((nextLayout: DashboardLayoutItem[]) => {
    setLayout(nextLayout);
    try {
      localStorage.setItem(STORAGE_KEYS.layout, JSON.stringify(nextLayout));
    } catch {
      // ignore
    }
    void savePreferenceRemote('dashboard_layout', nextLayout).catch(() => {});
  }, []);

  const moveCard = useCallback(
    (id: DashboardCardId, direction: 'up' | 'down') => {
      const visibleIds = layout.filter((c) => c.visible).map((c) => c.id);
      const visIdx = visibleIds.indexOf(id);
      if (visIdx === -1) return;
      const swapVisIdx = direction === 'up' ? visIdx - 1 : visIdx + 1;
      if (swapVisIdx < 0 || swapVisIdx >= visibleIds.length) return;

      const targetId = visibleIds[swapVisIdx];
      const next = [...layout];
      const idxA = next.findIndex((c) => c.id === id);
      const idxB = next.findIndex((c) => c.id === targetId);
      [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
      persistLayout(next);
    },
    [layout, persistLayout],
  );

  const toggleCardVisibility = useCallback(
    (id: DashboardCardId) => {
      const next = layout.map((item) =>
        item.id === id ? { ...item, visible: !item.visible } : item,
      );
      persistLayout(next);
    },
    [layout, persistLayout],
  );

  const resetLayout = useCallback(() => {
    persistLayout(DEFAULT_DASHBOARD_LAYOUT);
  }, [persistLayout]);

  const saveJournalEntry = useCallback((entry: JournalEntry) => {
    setAllTrades((prev) =>
      prev.map((t) => (t.id === entry.tradeId ? { ...t, journal: entry } : t)),
    );
    void saveJournalRemote(entry.tradeId, {
      notes: entry.notes,
      tags: entry.tags,
      mistakes: entry.mistakes,
      disciplineScore: entry.disciplineScore,
    }).catch(() => {});
  }, []);

  const saveMonthlyNote = useCallback((monthKey: string, note: string) => {
    setMonthlyNotes((prev) => ({ ...prev, [monthKey]: note }));
    void saveMonthlyNoteRemote(monthKey, note).catch(() => {});
  }, []);

  // Recompute live unrealized PnL when live ticker markPrice updates
  const positions = useMemo<OpenPosition[]>(() => {
    return rawPositions.map((pos) => {
      if (ticker && pos.productSymbol === ticker.symbol && ticker.markPrice > 0 && pos.contractValue > 0) {
        const dir = pos.side === 'long' ? 1 : -1;
        const unrealizedPnl = Number(
          (
            (ticker.markPrice - pos.entryPrice) *
            dir *
            pos.sizeContracts *
            pos.contractValue
          ).toFixed(4),
        );
        return {
          ...pos,
          markPrice: ticker.markPrice,
          unrealizedPnl,
        };
      }
      return pos;
    });
  }, [rawPositions, ticker]);

  const filteredTrades = useMemo(
    () => filterTradesByDateRange(allTrades, dateRange),
    [allTrades, dateRange],
  );

  const filteredEquityCurve = useMemo(
    () => filterEquityByDateRange(allEquityCurve, dateRange),
    [allEquityCurve, dateRange],
  );

  const value: TerminalContextValue = {
    loadingInitial,
    syncingNow,
    triggerSyncNow,
    exchangeName,
    primarySymbol,
    hasCredentials,
    authBlocked,
    privateWsAuthenticated,
    lastError,
    backendReachable,
    usdToInrRate,
    inrRateMode,
    liveFxRate,
    liveFxUpdatedAt,
    deltaPlatformInrRate,
    setInrRateMode,
    startingCapitalUsd,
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
    lastSyncIso,
    skeletonPreview,
    setSkeletonPreview,
    ticker,
    walletBalances,
    walletTransactions,
    positions,
    allTrades,
    filteredTrades,
    candles,
    allEquityCurve,
    filteredEquityCurve,
    layout,
    moveCard,
    toggleCardVisibility,
    resetLayout,
    saveJournalEntry,
    monthlyNotes,
    saveMonthlyNote,
    selectedTradeForInspector,
    setSelectedTradeForInspector,
  };

  return (
    <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>
  );
}
