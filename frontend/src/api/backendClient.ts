import type {
  BackendStatus,
  BtcTicker,
  CandleBar,
  EquityPoint,
  JournalEntry,
  OpenPosition,
  TradeRecord,
  WalletBalance,
  WalletTransaction,
} from '../types/trading';

const API_BASE = 'http://127.0.0.1:8000';
export const WS_STREAM_URL = 'ws://127.0.0.1:8000/ws/stream';

export interface TerminalSnapshotResponse {
  status: BackendStatus;
  primarySymbol: string | null;
  startingCapitalUsd: number;
  ticker: BtcTicker | null;
  walletBalances: WalletBalance[];
  walletTransactions: WalletTransaction[];
  positions: OpenPosition[];
  trades: TradeRecord[];
  candles: CandleBar[];
  equityCurve: EquityPoint[];
  monthlyNotes: Record<string, string>;
  preferences: Record<string, unknown>;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

export function fetchSnapshot(): Promise<TerminalSnapshotResponse> {
  return fetchJson<TerminalSnapshotResponse>(`${API_BASE}/api/snapshot`);
}

export function triggerManualSync(): Promise<{
  sync: Record<string, unknown>;
  snapshot: TerminalSnapshotResponse;
}> {
  return fetchJson(`${API_BASE}/api/sync`, { method: 'POST' });
}

export function saveJournalRemote(
  tradeId: string,
  payload: Omit<JournalEntry, 'tradeId' | 'updatedAt'>,
): Promise<JournalEntry> {
  return fetchJson<JournalEntry>(`${API_BASE}/api/journal/${encodeURIComponent(tradeId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function saveMonthlyNoteRemote(
  monthKey: string,
  note: string,
): Promise<{ monthKey: string; note: string; updatedAt: string }> {
  return fetchJson(`${API_BASE}/api/monthly-notes/${encodeURIComponent(monthKey)}`, {
    method: 'PUT',
    body: JSON.stringify({ note }),
  });
}

export function savePreferenceRemote(key: string, value: unknown): Promise<unknown> {
  return fetchJson(`${API_BASE}/api/preferences/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });
}
