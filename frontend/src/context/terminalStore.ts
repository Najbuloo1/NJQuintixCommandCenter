import { createContext, useContext } from 'react';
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

export interface TerminalContextValue {
  loadingInitial: boolean;
  syncingNow: boolean;
  triggerSyncNow: () => Promise<void>;
  exchangeName: string;
  primarySymbol: string | null;
  hasCredentials: boolean;
  authBlocked: boolean;
  privateWsAuthenticated: boolean;
  lastError: BackendErrorInfo | null;
  backendReachable: boolean;
  usdToInrRate: number;
  inrRateMode: InrRateMode;
  liveFxRate: number | null;
  liveFxUpdatedAt: string | null;
  deltaPlatformInrRate: number;
  setInrRateMode: (mode: InrRateMode) => void;
  startingCapitalUsd: number;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  currency: CurrencyMode;
  setCurrency: (c: CurrencyMode) => void;
  hideBalances: boolean;
  toggleHideBalances: () => void;
  dateRange: DateRangeFilter;
  setDateRange: (filter: DateRangeFilter) => void;
  connectionStatus: ConnectionStatus;
  lastUpdatedIso: string | null;
  lastSyncIso: string | null;
  skeletonPreview: boolean;
  setSkeletonPreview: (val: boolean) => void;
  ticker: BtcTicker | null;
  walletBalances: WalletBalance[];
  walletTransactions: WalletTransaction[];
  positions: OpenPosition[];
  allTrades: TradeRecord[];
  filteredTrades: TradeRecord[];
  candles: CandleBar[];
  allEquityCurve: EquityPoint[];
  filteredEquityCurve: EquityPoint[];
  layout: DashboardLayoutItem[];
  moveCard: (id: DashboardCardId, direction: 'up' | 'down') => void;
  toggleCardVisibility: (id: DashboardCardId) => void;
  resetLayout: () => void;
  saveJournalEntry: (entry: JournalEntry) => void;
  monthlyNotes: Record<string, string>;
  saveMonthlyNote: (monthKey: string, note: string) => void;
  selectedTradeForInspector: TradeRecord | null;
  setSelectedTradeForInspector: (trade: TradeRecord | null) => void;
}

export const TerminalContext = createContext<TerminalContextValue | null>(null);

export function useTerminal(): TerminalContextValue {
  const ctx = useContext(TerminalContext);
  if (!ctx) throw new Error('useTerminal must be used within TerminalProvider');
  return ctx;
}
