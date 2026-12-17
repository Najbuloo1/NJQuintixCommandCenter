import type { DashboardCardMeta, DashboardLayoutItem } from '../types/trading';

export const DASHBOARD_CARDS_CATALOG: DashboardCardMeta[] = [
  {
    id: 'account-value',
    title: 'Account Value & Margin',
    subtitle: 'Total equity, available funds & unrealized P&L',
    defaultSpan: 'two-thirds',
  },
  {
    id: 'net-pnl-periods',
    title: 'Net P&L Matrix',
    subtitle: 'Today, 7D, Month & All-Time net realized P&L',
    defaultSpan: 'one-third',
  },
  {
    id: 'btc-live-chart',
    title: 'BTCUSD Live Terminal',
    subtitle: 'Mark/Spot price & candlestick structure',
    defaultSpan: 'two-thirds',
  },
  {
    id: 'margin-liquidation',
    title: 'Liquidation & Margin Guard',
    subtitle: 'Buffer distance, leverage & maintenance margin',
    defaultSpan: 'one-third',
  },
  {
    id: 'open-positions',
    title: 'Open Margined Positions',
    subtitle: 'Active contracts, entry, mark & distance to liquidation',
    defaultSpan: 'full',
  },
  {
    id: 'equity-curve',
    title: 'Cumulative Equity Curve',
    subtitle: 'Closed P&L curve excluding deposits & withdrawals',
    defaultSpan: 'two-thirds',
  },
  {
    id: 'quick-analytics',
    title: 'Edge Snapshot',
    subtitle: 'Win rate, profit factor & expectancy for active filter',
    defaultSpan: 'one-third',
  },
  {
    id: 'fees-funding',
    title: 'Fees & Funding Ledger',
    subtitle: 'Maker/taker commissions & perpetual funding impact',
    defaultSpan: 'half',
  },
  {
    id: 'risk-pulse',
    title: 'Live Risk Pulse',
    subtitle: 'Effective leverage & real-time safety warnings',
    defaultSpan: 'half',
  },
];

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayoutItem[] = [
  { id: 'account-value', visible: true },
  { id: 'net-pnl-periods', visible: true },
  { id: 'btc-live-chart', visible: true },
  { id: 'margin-liquidation', visible: true },
  { id: 'open-positions', visible: true },
  { id: 'equity-curve', visible: true },
  { id: 'quick-analytics', visible: true },
  { id: 'fees-funding', visible: false },
  { id: 'risk-pulse', visible: false },
];
