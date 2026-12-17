import type { CurrencyMode } from '../types/trading';

const IST_TIMEZONE = 'Asia/Kolkata';

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const istShortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
});

const istTimeOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const istDateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const istHourFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: IST_TIMEZONE,
  hour: 'numeric',
  hour12: false,
});

const istWeekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: IST_TIMEZONE,
  weekday: 'short',
});

export function formatIstDateTime(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return `${istDateTimeFormatter.format(date)} IST`;
}

export function formatIstShortDate(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return istShortDateFormatter.format(date);
}

export function formatIstTimeOnly(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return `${istTimeOnlyFormatter.format(date)} IST`;
}

export function getIstDateKey(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  return istDateKeyFormatter.format(date); // YYYY-MM-DD
}

export function getIstHour(input: string | number | Date): number {
  const date = input instanceof Date ? input : new Date(input);
  const hourStr = istHourFormatter.format(date);
  const parsed = Number.parseInt(hourStr, 10);
  return parsed === 24 ? 0 : parsed;
}

export function getIstWeekday(input: string | number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  return istWeekdayFormatter.format(date); // Mon, Tue, ...
}

export function convertUsdToDisplay(
  usdValue: number,
  currency: CurrencyMode,
  usdToInrRate: number,
): number {
  return currency === 'INR' ? usdValue * usdToInrRate : usdValue;
}

export function formatMoney(
  usdValue: number | null | undefined,
  currency: CurrencyMode,
  usdToInrRate: number,
  hideBalances = false,
  options?: {
    signed?: boolean;
    decimals?: number;
    compact?: boolean;
  },
): string {
  if (hideBalances) {
    return currency === 'INR' ? '₹••••••' : '$••••••';
  }
  if (usdValue === null || usdValue === undefined || Number.isNaN(usdValue)) {
    return '—';
  }

  const converted = convertUsdToDisplay(usdValue, currency, usdToInrRate);
  const abs = Math.abs(converted);
  const decimals = options?.decimals ?? (currency === 'INR' ? 0 : 2);
  const sign =
    converted < -1e-9 ? '-' : options?.signed && converted > 1e-9 ? '+' : '';
  const symbol = currency === 'INR' ? '₹' : '$';

  if (options?.compact && abs >= 1000) {
    const formatted = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(abs);
    return `${sign}${symbol}${formatted}`;
  }

  const formatted = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);

  return `${sign}${symbol}${formatted}`;
}

export function formatPrice(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `$${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)}`;
}

export function formatBtcQty(contracts: number, contractValue: number): string {
  const btc = Math.abs(contracts) * contractValue;
  return `${btc.toFixed(4)} BTC`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return `${days}d ${remHrs}h`;
  }
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatPercent(value: number | null | undefined, signed = true): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value < -1e-9 ? '-' : signed && value > 1e-9 ? '+' : '';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}
