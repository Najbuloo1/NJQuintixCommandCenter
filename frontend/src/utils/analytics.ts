import type {
  DateRangeFilter,
  EquityPoint,
  OpenPosition,
  TradeRecord,
} from '../types/trading';
import { getIstDateKey, getIstHour, getIstWeekday } from './format';

function shiftIstDateKey(referenceKey: string, deltaDays: number): string {
  const [y, m, d] = referenceKey.split('-').map(Number);
  const utcMs = Date.UTC(y, m - 1, d + deltaDays, 6, 0, 0);
  return getIstDateKey(utcMs);
}

export function resolveDateBounds(
  filter: DateRangeFilter,
  referenceDate: Date = new Date(),
): { startKey: string | null; endKey: string | null } {
  const todayKey = getIstDateKey(referenceDate);

  switch (filter.preset) {
    case 'today':
      return { startKey: todayKey, endKey: todayKey };
    case '7d':
      return { startKey: shiftIstDateKey(todayKey, -6), endKey: todayKey };
    case '30d':
      return { startKey: shiftIstDateKey(todayKey, -29), endKey: todayKey };
    case '90d':
      return { startKey: shiftIstDateKey(todayKey, -89), endKey: todayKey };
    case 'custom':
      return {
        startKey: filter.customStart || null,
        endKey: filter.customEnd || null,
      };
    case 'all':
    default:
      return { startKey: null, endKey: null };
  }
}

export function filterTradesByDateRange(
  trades: TradeRecord[],
  filter: DateRangeFilter,
  referenceDate: Date = new Date(),
): TradeRecord[] {
  const { startKey, endKey } = resolveDateBounds(filter, referenceDate);
  if (!startKey && !endKey) return trades;

  return trades.filter((trade) => {
    const exitKey = getIstDateKey(trade.exitTime);
    if (startKey && exitKey < startKey) return false;
    if (endKey && exitKey > endKey) return false;
    return true;
  });
}

export function filterEquityByDateRange(
  points: EquityPoint[],
  filter: DateRangeFilter,
  referenceDate: Date = new Date(),
): EquityPoint[] {
  const { startKey, endKey } = resolveDateBounds(filter, referenceDate);
  if (!startKey && !endKey) return points;

  return points.filter((point) => {
    if (startKey && point.time < startKey) return false;
    if (endKey && point.time > endKey) return false;
    return true;
  });
}

export interface AnalyticsSummary {
  tradeCount: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRatePct: number | null;
  profitFactor: number | null;
  totalGrossPnlUsd: number;
  totalFeesUsd: number;
  totalFundingUsd: number;
  totalNetPnlUsd: number;
  avgWinUsd: number | null;
  avgLossUsd: number | null;
  expectancyUsd: number | null;
  bestTrade: TradeRecord | null;
  worstTrade: TradeRecord | null;
  maxDrawdownUsd: number;
  maxDrawdownPct: number;
  currentStreak: { type: 'win' | 'loss' | 'none'; count: number };
  maxWinStreak: number;
  maxLossStreak: number;
  avgHoldingSeconds: number | null;
  longStats: { count: number; winRatePct: number | null; netPnlUsd: number };
  shortStats: { count: number; winRatePct: number | null; netPnlUsd: number };
  byHourIst: Array<{ hour: number; label: string; netPnlUsd: number; count: number }>;
  byWeekdayIst: Array<{ weekday: string; netPnlUsd: number; count: number; wins: number }>;
}

const WEEKDAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function computeAnalytics(
  trades: TradeRecord[],
  startingEquityUsd: number,
): AnalyticsSummary {
  const sorted = [...trades].sort(
    (a, b) => new Date(a.exitTime).getTime() - new Date(b.exitTime).getTime(),
  );

  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;
  let totalGrossPnlUsd = 0;
  let totalFeesUsd = 0;
  let totalFundingUsd = 0;
  let totalNetPnlUsd = 0;
  let totalHoldingSeconds = 0;

  let bestTrade: TradeRecord | null = null;
  let worstTrade: TradeRecord | null = null;

  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let runningWinStreak = 0;
  let runningLossStreak = 0;

  let longCount = 0;
  let longWins = 0;
  let longNetPnl = 0;
  let shortCount = 0;
  let shortWins = 0;
  let shortNetPnl = 0;

  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    netPnlUsd: 0,
    count: 0,
  }));

  const weekdayMap = new Map<string, { netPnlUsd: number; count: number; wins: number }>();
  for (const wd of WEEKDAY_ORDER) {
    weekdayMap.set(wd, { netPnlUsd: 0, count: 0, wins: 0 });
  }

  // Drawdown tracked on closed equity curve starting at startingEquityUsd
  let equity = startingEquityUsd;
  let peakEquity = startingEquityUsd;
  let maxDrawdownUsd = 0;
  let maxDrawdownPct = 0;

  for (const t of sorted) {
    totalGrossPnlUsd += t.grossPnlUsd;
    totalFeesUsd += t.feesUsd;
    totalFundingUsd += t.fundingUsd;
    totalNetPnlUsd += t.netPnlUsd;
    totalHoldingSeconds += t.holdingDurationSeconds;

    if (!bestTrade || t.netPnlUsd > bestTrade.netPnlUsd) bestTrade = t;
    if (!worstTrade || t.netPnlUsd < worstTrade.netPnlUsd) worstTrade = t;

    if (t.netPnlUsd > 0) {
      wins += 1;
      sumWins += t.netPnlUsd;
      runningWinStreak += 1;
      runningLossStreak = 0;
      if (runningWinStreak > maxWinStreak) maxWinStreak = runningWinStreak;
    } else if (t.netPnlUsd < 0) {
      losses += 1;
      sumLossesAbs += Math.abs(t.netPnlUsd);
      runningLossStreak += 1;
      runningWinStreak = 0;
      if (runningLossStreak > maxLossStreak) maxLossStreak = runningLossStreak;
    } else {
      breakeven += 1;
    }

    if (t.side === 'long') {
      longCount += 1;
      longNetPnl += t.netPnlUsd;
      if (t.netPnlUsd > 0) longWins += 1;
    } else {
      shortCount += 1;
      shortNetPnl += t.netPnlUsd;
      if (t.netPnlUsd > 0) shortWins += 1;
    }

    const hour = getIstHour(t.entryTime);
    if (hourBuckets[hour]) {
      hourBuckets[hour].netPnlUsd += t.netPnlUsd;
      hourBuckets[hour].count += 1;
    }

    const wd = getIstWeekday(t.entryTime);
    const wdBucket = weekdayMap.get(wd);
    if (wdBucket) {
      wdBucket.netPnlUsd += t.netPnlUsd;
      wdBucket.count += 1;
      if (t.netPnlUsd > 0) wdBucket.wins += 1;
    }

    equity += t.netPnlUsd;
    if (equity > peakEquity) peakEquity = equity;
    const ddUsd = peakEquity - equity;
    const ddPct = peakEquity > 0 ? (ddUsd / peakEquity) * 100 : 0;
    if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = ddUsd;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
  }

  const tradeCount = sorted.length;
  const winRatePct = tradeCount > 0 ? (wins / tradeCount) * 100 : null;
  const avgWinUsd = wins > 0 ? sumWins / wins : null;
  const avgLossUsd = losses > 0 ? -(sumLossesAbs / losses) : null;
  const profitFactor =
    sumLossesAbs > 0 ? sumWins / sumLossesAbs : sumWins > 0 ? null : null;
  const expectancyUsd = tradeCount > 0 ? totalNetPnlUsd / tradeCount : null;

  const currentStreak: AnalyticsSummary['currentStreak'] =
    runningWinStreak > 0
      ? { type: 'win', count: runningWinStreak }
      : runningLossStreak > 0
        ? { type: 'loss', count: runningLossStreak }
        : { type: 'none', count: 0 };

  return {
    tradeCount,
    wins,
    losses,
    breakeven,
    winRatePct,
    profitFactor,
    totalGrossPnlUsd,
    totalFeesUsd,
    totalFundingUsd,
    totalNetPnlUsd,
    avgWinUsd,
    avgLossUsd,
    expectancyUsd,
    bestTrade,
    worstTrade,
    maxDrawdownUsd,
    maxDrawdownPct,
    currentStreak,
    maxWinStreak,
    maxLossStreak,
    avgHoldingSeconds: tradeCount > 0 ? totalHoldingSeconds / tradeCount : null,
    longStats: {
      count: longCount,
      winRatePct: longCount > 0 ? (longWins / longCount) * 100 : null,
      netPnlUsd: longNetPnl,
    },
    shortStats: {
      count: shortCount,
      winRatePct: shortCount > 0 ? (shortWins / shortCount) * 100 : null,
      netPnlUsd: shortNetPnl,
    },
    byHourIst: hourBuckets,
    byWeekdayIst: WEEKDAY_ORDER.map((weekday) => {
      const entry = weekdayMap.get(weekday)!;
      return { weekday, ...entry };
    }),
  };
}

export function computePeriodNetPnl(
  trades: TradeRecord[],
  referenceDate: Date = new Date(),
): {
  todayUsd: number;
  weekUsd: number;
  monthUsd: number;
  allTimeUsd: number;
} {
  const todayKey = getIstDateKey(referenceDate);
  const weekStartKey = shiftIstDateKey(todayKey, -6);
  const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

  let todayUsd = 0;
  let weekUsd = 0;
  let monthUsd = 0;
  let allTimeUsd = 0;

  for (const t of trades) {
    const exitKey = getIstDateKey(t.exitTime);
    allTimeUsd += t.netPnlUsd;
    if (exitKey === todayKey) todayUsd += t.netPnlUsd;
    if (exitKey >= weekStartKey && exitKey <= todayKey) weekUsd += t.netPnlUsd;
    if (exitKey.startsWith(monthPrefix)) monthUsd += t.netPnlUsd;
  }

  return { todayUsd, weekUsd, monthUsd, allTimeUsd };
}

export interface RiskSummary {
  totalNotionalUsd: number;
  totalMarginUsedUsd: number;
  effectiveLeverage: number;
  marginUtilizationPct: number;
  nearestLiquidationDistPct: number | null;
  warnings: Array<{ level: 'critical' | 'warning' | 'ok'; message: string }>;
}

export function computeRiskSummary(
  positions: OpenPosition[],
  accountEquityUsd: number,
  todayNetPnlUsd: number,
): RiskSummary {
  let totalNotionalUsd = 0;
  let totalMarginUsedUsd = 0;
  let nearestLiquidationDistPct: number | null = null;

  for (const pos of positions) {
    const btcSize = Math.abs(pos.sizeContracts) * pos.contractValue;
    const notional = btcSize * pos.markPrice;
    totalNotionalUsd += notional;
    totalMarginUsedUsd += pos.margin;

    if (pos.liquidationPrice && pos.markPrice > 0) {
      const distPct =
        (Math.abs(pos.markPrice - pos.liquidationPrice) / pos.markPrice) * 100;
      if (nearestLiquidationDistPct === null || distPct < nearestLiquidationDistPct) {
        nearestLiquidationDistPct = distPct;
      }
    }
  }

  const effectiveLeverage =
    accountEquityUsd > 0 ? totalNotionalUsd / accountEquityUsd : 0;
  const marginUtilizationPct =
    accountEquityUsd > 0 ? (totalMarginUsedUsd / accountEquityUsd) * 100 : 0;

  const warnings: RiskSummary['warnings'] = [];
  if (effectiveLeverage >= 10) {
    warnings.push({
      level: 'critical',
      message: `High effective leverage (${effectiveLeverage.toFixed(2)}x) across open BTC positions.`,
    });
  } else if (effectiveLeverage >= 5) {
    warnings.push({
      level: 'warning',
      message: `Moderate effective leverage (${effectiveLeverage.toFixed(2)}x). Monitor volatility closely.`,
    });
  }

  if (nearestLiquidationDistPct !== null && nearestLiquidationDistPct < 5) {
    warnings.push({
      level: 'critical',
      message: `Nearest liquidation is only ${nearestLiquidationDistPct.toFixed(2)}% away from mark price.`,
    });
  } else if (nearestLiquidationDistPct !== null && nearestLiquidationDistPct < 12) {
    warnings.push({
      level: 'warning',
      message: `Liquidation buffer is ${nearestLiquidationDistPct.toFixed(2)}% from current mark price.`,
    });
  }

  if (accountEquityUsd > 0 && todayNetPnlUsd < -(accountEquityUsd * 0.04)) {
    warnings.push({
      level: 'warning',
      message: `Daily drawdown exceeds 4% of equity today.`,
    });
  }

  if (warnings.length === 0) {
    warnings.push({
      level: 'ok',
      message: 'Exposure, margin utilization, and liquidation distance are within healthy thresholds.',
    });
  }

  return {
    totalNotionalUsd,
    totalMarginUsedUsd,
    effectiveLeverage,
    marginUtilizationPct,
    nearestLiquidationDistPct,
    warnings,
  };
}
