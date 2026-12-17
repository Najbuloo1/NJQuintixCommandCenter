import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { CandleBar, CurrencyMode, EquityPoint } from '../../types/trading';
import { convertUsdToDisplay, formatIstDateTime } from '../../utils/format';

function formatIstAxisTick(time: Time, tickMarkType: number): string {
  const date =
    typeof time === 'number'
      ? new Date(time * 1000)
      : typeof time === 'string'
        ? new Date(`${time}T00:00:00+05:30`)
        : new Date(Date.UTC(time.year, time.month - 1, time.day));

  if (Number.isNaN(date.getTime())) return '';

  if (tickMarkType <= 1) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      year: '2-digit',
    }).format(date);
  }
  if (tickMarkType === 2) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function snapToNearestCandleTime(candles: CandleBar[], targetIso: string): UTCTimestamp | null {
  if (candles.length === 0) return null;
  const targetSec = Math.floor(new Date(targetIso).getTime() / 1000);
  let best = candles[0].time;
  let bestDiff = Math.abs(best - targetSec);
  for (const bar of candles) {
    const diff = Math.abs(bar.time - targetSec);
    if (diff < bestDiff) {
      best = bar.time;
      bestDiff = diff;
    }
  }
  return best as UTCTimestamp;
}

export interface TradeMarkerOverlay {
  side: 'long' | 'short';
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
}

interface BtcCandleChartProps {
  candles: CandleBar[];
  height?: number;
  livePrice?: number;
  positionOverlay?: {
    entryPrice: number;
    liquidationPrice: number | null;
    side: 'long' | 'short';
  } | null;
  tradeOverlay?: TradeMarkerOverlay | null;
}

export function BtcCandleChart({
  candles,
  height = 320,
  livePrice,
  positionOverlay,
  tradeOverlay,
}: BtcCandleChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#94a3b8',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.06)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.06)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
        scaleMargins: { top: 0.1, bottom: 0.22 },
      },
      timeScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: number) =>
          formatIstAxisTick(time, tickMarkType),
      },
      crosshair: {
        vertLine: {
          color: 'rgba(34, 211, 238, 0.45)',
          labelBackgroundColor: '#0f172a',
        },
        horzLine: {
          color: 'rgba(34, 211, 238, 0.45)',
          labelBackgroundColor: '#0f172a',
        },
      },
      localization: {
        timeFormatter: (time: Time) => {
          if (typeof time === 'number') {
            return formatIstDateTime(time * 1000);
          }
          return String(time);
        },
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#34d399',
      wickDownColor: '#fb7185',
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [height]);

  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (!chart || !candleSeries || !volumeSeries || candles.length === 0) return;

    const formattedCandles = candles.map((bar, idx) => {
      const isLast = idx === candles.length - 1;
      const close = isLast && livePrice !== undefined ? livePrice : bar.close;
      const high = Math.max(bar.high, close);
      const low = Math.min(bar.low, close);
      return {
        time: bar.time as UTCTimestamp,
        open: bar.open,
        high,
        low,
        close,
      };
    });

    const formattedVolume = formattedCandles.map((bar, idx) => ({
      time: bar.time,
      value: candles[idx].volume,
      color:
        bar.close >= bar.open
          ? 'rgba(16, 185, 129, 0.25)'
          : 'rgba(244, 63, 94, 0.25)',
    }));

    candleSeries.setData(formattedCandles);
    volumeSeries.setData(formattedVolume);

    // Price lines for open position or inspected trade
    const priceLines: ReturnType<typeof candleSeries.createPriceLine>[] = [];

    if (positionOverlay) {
      priceLines.push(
        candleSeries.createPriceLine({
          price: positionOverlay.entryPrice,
          color: '#22d3ee',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `ENTRY (${positionOverlay.side.toUpperCase()})`,
        }),
      );
      if (positionOverlay.liquidationPrice) {
        priceLines.push(
          candleSeries.createPriceLine({
            price: positionOverlay.liquidationPrice,
            color: '#f43f5e',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'LIQ',
          }),
        );
      }
    }

    let markersPlugin: ReturnType<typeof createSeriesMarkers<Time>> | null = null;

    if (tradeOverlay) {
      priceLines.push(
        candleSeries.createPriceLine({
          price: tradeOverlay.entryPrice,
          color: '#22d3ee',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `ENTRY $${tradeOverlay.entryPrice.toLocaleString()}`,
        }),
      );
      priceLines.push(
        candleSeries.createPriceLine({
          price: tradeOverlay.exitPrice,
          color: '#a855f7',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `EXIT $${tradeOverlay.exitPrice.toLocaleString()}`,
        }),
      );

      const entryT = snapToNearestCandleTime(candles, tradeOverlay.entryTime);
      const exitT = snapToNearestCandleTime(candles, tradeOverlay.exitTime);

      if (entryT && exitT) {
        const markers: SeriesMarker<Time>[] = [
          {
            time: entryT,
            position: tradeOverlay.side === 'long' ? 'belowBar' : 'aboveBar',
            color: '#22d3ee',
            shape: tradeOverlay.side === 'long' ? 'arrowUp' : 'arrowDown',
            text: `Entry @ $${tradeOverlay.entryPrice.toLocaleString()}`,
          },
          {
            time: exitT,
            position: tradeOverlay.side === 'long' ? 'aboveBar' : 'belowBar',
            color: '#a855f7',
            shape: tradeOverlay.side === 'long' ? 'arrowDown' : 'arrowUp',
            text: `Exit @ $${tradeOverlay.exitPrice.toLocaleString()}`,
          },
        ].sort((a, b) => Number(a.time) - Number(b.time)) as SeriesMarker<Time>[];

        markersPlugin = createSeriesMarkers(candleSeries, markers);
      }

      // Focus visible window around trade
      const entrySec = Math.floor(new Date(tradeOverlay.entryTime).getTime() / 1000);
      const exitSec = Math.floor(new Date(tradeOverlay.exitTime).getTime() / 1000);
      const pad = Math.max(3600 * 6, (exitSec - entrySec) * 2);
      chart.timeScale().setVisibleRange({
        from: Math.max(candles[0].time, entrySec - pad) as UTCTimestamp,
        to: Math.min(candles[candles.length - 1].time, exitSec + pad) as UTCTimestamp,
      });
    } else {
      chart.timeScale().fitContent();
    }

    return () => {
      for (const pl of priceLines) {
        candleSeries.removePriceLine(pl);
      }
      if (markersPlugin) {
        markersPlugin.setMarkers([]);
      }
    };
  }, [candles, livePrice, positionOverlay, tradeOverlay]);

  return <div ref={containerRef} className="w-full" style={{ height }} />;
}

interface EquityCurveChartProps {
  points: EquityPoint[];
  currency: CurrencyMode;
  usdToInrRate: number;
  hideBalances: boolean;
  height?: number;
}

export function EquityCurveChart({
  points,
  currency,
  usdToInrRate,
  hideBalances,
  height = 250,
}: EquityCurveChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const areaSeriesRef = useRef<ISeriesApi<'Area'> | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#94a3b8',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.05)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.06)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
        visible: !hideBalances,
      },
      timeScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
      },
      crosshair: {
        vertLine: { color: 'rgba(139, 92, 246, 0.45)', labelBackgroundColor: '#0f172a' },
        horzLine: { color: 'rgba(139, 92, 246, 0.45)', labelBackgroundColor: '#0f172a' },
      },
      localization: {
        priceFormatter: (price: number) => {
          if (hideBalances) return '••••';
          const symbol = currency === 'INR' ? '₹' : '$';
          return `${symbol}${Math.round(price).toLocaleString(
            currency === 'INR' ? 'en-IN' : 'en-US',
          )}`;
        },
      },
    });

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: '#22d3ee',
      topColor: 'rgba(34, 211, 238, 0.32)',
      bottomColor: 'rgba(139, 92, 246, 0.02)',
      lineWidth: 2,
    });

    chartRef.current = chart;
    areaSeriesRef.current = areaSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      areaSeriesRef.current = null;
    };
  }, [height, currency, hideBalances]);

  useEffect(() => {
    const chart = chartRef.current;
    const areaSeries = areaSeriesRef.current;
    if (!chart || !areaSeries) return;

    if (points.length === 0) {
      areaSeries.setData([]);
      return;
    }

    const dedup = new Map<string, number>();
    for (const p of points) {
      dedup.set(p.time, convertUsdToDisplay(p.equityUsd, currency, usdToInrRate));
    }

    const seriesData = Array.from(dedup.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, value]) => ({
        time,
        value: Number(value.toFixed(2)),
      }));

    areaSeries.setData(seriesData);
    chart.timeScale().fitContent();
  }, [points, currency, usdToInrRate]);

  if (points.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-700/60 text-xs text-slate-400"
      >
        No equity points in the selected date range.
      </div>
    );
  }

  return <div ref={containerRef} className="w-full" style={{ height }} />;
}
