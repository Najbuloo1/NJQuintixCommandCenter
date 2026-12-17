export type PageId =
  | 'command-center'
  | 'trades'
  | 'analytics'
  | 'calendar'
  | 'monthly-review'
  | 'journal'
  | 'risk'
  | 'settings';

export type ConnectionStatus = 'live' | 'reconnecting' | 'offline';

export type CurrencyMode = 'USD' | 'INR';

export type DateRangePreset = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom';

export interface DateRangeFilter {
  preset: DateRangePreset;
  customStart?: string; // YYYY-MM-DD in IST
  customEnd?: string; // YYYY-MM-DD in IST
}

export interface BackendErrorInfo {
  message: string;
  status_code?: number | null;
  error_code?: string | null;
  endpoint?: string;
  is_permission_or_auth_error?: boolean;
}

export type InrRateMode = 'live_fx' | 'delta_fixed';

export interface BackendStatus {
  connectionStatus: ConnectionStatus;
  hasCredentials: boolean;
  authBlocked: boolean;
  privateWsAuthenticated: boolean;
  lastError: BackendErrorInfo | null;
  lastSyncIso: string | null;
  lastLiveUpdateIso: string | null;
  usdToInrRate: number;
  inrRateMode: InrRateMode;
  liveFxRate: number | null;
  liveFxUpdatedAt: string | null;
  deltaPlatformInrRate: number;
  exchangeName: string;
}

export interface WalletBalance {
  assetId: number;
  assetSymbol: string;
  balance: number;
  availableBalance: number;
  orderMargin: number;
  positionMargin: number;
}

export interface OpenPosition {
  id: number;
  productId: number;
  productSymbol: string;
  side: 'long' | 'short';
  sizeContracts: number;
  contractValue: number;
  contractUnitCurrency: string;
  entryPrice: number;
  markPrice: number;
  liquidationPrice: number | null;
  margin: number;
  marginMode: 'isolated' | 'cross' | string;
  leverage: number;
  realizedPnl: number;
  realizedFunding: number;
  unrealizedPnl: number;
  updatedAt: string;
}

export interface TradeFill {
  id: number | string;
  orderId: string;
  time: string;
  side: 'buy' | 'sell';
  sizeContracts: number;
  price: number;
  role: 'maker' | 'taker' | string;
  commissionUsd: number;
  fillType: string;
}

export interface JournalEntry {
  tradeId: string;
  notes: string;
  tags: string[];
  mistakes: string[];
  disciplineScore: 1 | 2 | 3 | 4 | 5;
  updatedAt: string;
}

export interface TradeRecord {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
  sizeContracts: number;
  contractValue: number;
  contractUnitCurrency: string;
  leverage: number | null;
  grossPnlUsd: number;
  feesUsd: number; // positive = fee paid, negative = maker rebate
  fundingUsd: number; // positive = received, negative = paid
  netPnlUsd: number;
  holdingDurationSeconds: number;
  fills: TradeFill[];
  journal?: JournalEntry | null;
}

export interface WalletTransaction {
  id: string;
  transactionType: string;
  amountUsd: number;
  assetSymbol: string;
  createdAt: string;
  note?: string;
}

export interface CandleBar {
  time: number; // epoch seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface EquityPoint {
  time: string; // YYYY-MM-DD in IST
  timestamp: number;
  equityUsd: number;
  cumulativePnlUsd: number;
  dailyPnlUsd: number;
  drawdownPct: number;
}

export interface BtcTicker {
  symbol: string;
  markPrice: number;
  spotPrice: number;
  lastPrice: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volume24hUsd: number;
  fundingRatePct: number;
  openInterestUsd: number;
  contractValue: number;
  contractUnitCurrency: string;
  settlingAsset?: string;
  quotingAsset?: string;
}

export type DashboardCardId =
  | 'account-value'
  | 'net-pnl-periods'
  | 'btc-live-chart'
  | 'open-positions'
  | 'margin-liquidation'
  | 'equity-curve'
  | 'quick-analytics'
  | 'fees-funding'
  | 'risk-pulse';

export interface DashboardCardMeta {
  id: DashboardCardId;
  title: string;
  subtitle: string;
  defaultSpan: 'full' | 'two-thirds' | 'half' | 'one-third';
}

export interface DashboardLayoutItem {
  id: DashboardCardId;
  visible: boolean;
}
