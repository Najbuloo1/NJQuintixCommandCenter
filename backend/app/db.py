from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator


SCHEMA_SQL = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    symbol TEXT NOT NULL,
    description TEXT,
    contract_type TEXT,
    contract_value REAL NOT NULL,
    contract_unit_currency TEXT NOT NULL,
    quoting_asset TEXT,
    settling_asset TEXT,
    underlying_asset TEXT,
    tick_size REAL,
    initial_margin REAL,
    maintenance_margin REAL,
    maker_commission_rate REAL,
    taker_commission_rate REAL,
    raw_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_balances (
    asset_id INTEGER PRIMARY KEY,
    asset_symbol TEXT NOT NULL,
    balance REAL NOT NULL,
    available_balance REAL NOT NULL,
    order_margin REAL NOT NULL,
    position_margin REAL NOT NULL,
    raw_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
    id TEXT PRIMARY KEY,
    asset_id INTEGER,
    asset_symbol TEXT,
    transaction_type TEXT NOT NULL,
    amount REAL NOT NULL,
    balance_after REAL,
    product_id INTEGER,
    created_at TEXT NOT NULL,
    raw_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wtx_created_at ON wallet_transactions(created_at);

CREATE TABLE IF NOT EXISTS positions (
    product_id INTEGER PRIMARY KEY,
    product_symbol TEXT NOT NULL,
    size REAL NOT NULL,
    entry_price REAL NOT NULL,
    mark_price REAL NOT NULL,
    liquidation_price REAL,
    margin REAL NOT NULL,
    margin_mode TEXT NOT NULL,
    leverage REAL NOT NULL,
    realized_pnl REAL NOT NULL,
    realized_funding REAL NOT NULL,
    unrealized_pnl REAL NOT NULL,
    raw_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    product_id INTEGER,
    product_symbol TEXT,
    side TEXT,
    order_type TEXT,
    state TEXT,
    size REAL,
    unfilled_size REAL,
    executed_size REAL,
    limit_price REAL,
    average_fill_price REAL,
    reduce_only INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT,
    raw_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

CREATE TABLE IF NOT EXISTS fills (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    product_id INTEGER,
    product_symbol TEXT,
    side TEXT NOT NULL,
    size REAL NOT NULL,
    price REAL NOT NULL,
    role TEXT,
    realized_pnl REAL,
    commission REAL,
    fill_type TEXT,
    created_at TEXT NOT NULL,
    raw_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fills_created_at ON fills(created_at);

CREATE TABLE IF NOT EXISTS candles (
    symbol TEXT NOT NULL,
    resolution TEXT NOT NULL,
    time INTEGER NOT NULL,
    open REAL NOT NULL,
    high REAL NOT NULL,
    low REAL NOT NULL,
    close REAL NOT NULL,
    volume REAL NOT NULL,
    PRIMARY KEY (symbol, resolution, time)
);

CREATE TABLE IF NOT EXISTS tickers (
    symbol TEXT PRIMARY KEY,
    product_id INTEGER,
    mark_price REAL,
    spot_price REAL,
    last_price REAL,
    high REAL,
    low REAL,
    volume REAL,
    open_interest REAL,
    funding_rate REAL,
    change_24h_pct REAL,
    raw_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trade_journal (
    trade_id TEXT PRIMARY KEY,
    notes TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    mistakes_json TEXT NOT NULL DEFAULT '[]',
    discipline_score INTEGER NOT NULL DEFAULT 4,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monthly_notes (
    month_key TEXT PRIMARY KEY,
    note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_preferences (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
"""


def init_db(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(str(db_path)) as conn:
        conn.executescript(SCHEMA_SQL)
        conn.commit()


@contextmanager
def get_conn(db_path: Path) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(db_path), timeout=30.0)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def set_sync_meta(conn: sqlite3.Connection, key: str, value: Any, updated_at: str) -> None:
    serialized = value if isinstance(value, str) else json.dumps(value)
    conn.execute(
        """
        INSERT INTO sync_state (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
        """,
        (key, serialized, updated_at),
    )


def get_sync_meta(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM sync_state").fetchall()
    return {row["key"]: row["value"] for row in rows}
