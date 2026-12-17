from __future__ import annotations

import json
import sqlite3
import time
from datetime import datetime, timezone
from typing import Any

from .config import Settings
from .db import get_conn, set_sync_meta
from .delta_client import DeltaApiError, DeltaReadOnlyClient


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _to_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _to_optional_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _extract_symbol(field: Any) -> str | None:
    if isinstance(field, dict):
        sym = field.get("symbol")
        return str(sym) if sym else None
    if field is not None and field != "":
        return str(field)
    return None


def _upsert_products(conn: sqlite3.Connection, products: list[dict[str, Any]], now_iso: str) -> None:
    for p in products:
        pid = p.get("id")
        if pid is None:
            continue
        conn.execute(
            """
            INSERT INTO products (
                id, symbol, description, contract_type, contract_value,
                contract_unit_currency, quoting_asset, settling_asset, underlying_asset,
                tick_size, initial_margin, maintenance_margin,
                maker_commission_rate, taker_commission_rate, raw_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                symbol=excluded.symbol,
                description=excluded.description,
                contract_type=excluded.contract_type,
                contract_value=excluded.contract_value,
                contract_unit_currency=excluded.contract_unit_currency,
                quoting_asset=excluded.quoting_asset,
                settling_asset=excluded.settling_asset,
                underlying_asset=excluded.underlying_asset,
                tick_size=excluded.tick_size,
                initial_margin=excluded.initial_margin,
                maintenance_margin=excluded.maintenance_margin,
                maker_commission_rate=excluded.maker_commission_rate,
                taker_commission_rate=excluded.taker_commission_rate,
                raw_json=excluded.raw_json,
                updated_at=excluded.updated_at
            """,
            (
                int(pid),
                str(p.get("symbol", "")),
                str(p.get("description") or ""),
                str(p.get("contract_type") or ""),
                _to_float(p.get("contract_value"), 1.0),
                str(p.get("contract_unit_currency") or _extract_symbol(p.get("underlying_asset")) or ""),
                _extract_symbol(p.get("quoting_asset")),
                _extract_symbol(p.get("settling_asset")),
                _extract_symbol(p.get("underlying_asset")),
                _to_optional_float(p.get("tick_size")),
                _to_optional_float(p.get("initial_margin")),
                _to_optional_float(p.get("maintenance_margin")),
                _to_optional_float(p.get("maker_commission_rate")),
                _to_optional_float(p.get("taker_commission_rate")),
                json.dumps(p),
                now_iso,
            ),
        )


def _upsert_tickers(conn: sqlite3.Connection, tickers: list[dict[str, Any]], now_iso: str) -> None:
    for t in tickers:
        sym = t.get("symbol")
        if not sym:
            continue
        close_p = _to_optional_float(t.get("close"))
        open_p = _to_optional_float(t.get("open"))
        change_pct = _to_optional_float(t.get("mark_change_24h"))
        if change_pct is None:
            change_pct = _to_optional_float(t.get("ltp_change_24h"))
        if change_pct is None and close_p and open_p and open_p > 0:
            change_pct = ((close_p - open_p) / open_p) * 100.0

        # Delta Exchange v2/tickers returns funding_rate already as percentage (e.g. "0.01" = 0.01%)
        fr_pct = _to_optional_float(t.get("funding_rate"))
        vol_usd = _to_optional_float(t.get("turnover_usd")) or _to_optional_float(t.get("volume"))
        oi_usd = _to_optional_float(t.get("oi_value_usd")) or _to_optional_float(t.get("open_interest"))

        conn.execute(
            """
            INSERT INTO tickers (
                symbol, product_id, mark_price, spot_price, last_price,
                high, low, volume, open_interest, funding_rate, change_24h_pct,
                raw_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(symbol) DO UPDATE SET
                product_id=excluded.product_id,
                mark_price=excluded.mark_price,
                spot_price=excluded.spot_price,
                last_price=excluded.last_price,
                high=excluded.high,
                low=excluded.low,
                volume=excluded.volume,
                open_interest=excluded.open_interest,
                funding_rate=excluded.funding_rate,
                change_24h_pct=excluded.change_24h_pct,
                raw_json=excluded.raw_json,
                updated_at=excluded.updated_at
            """,
            (
                str(sym),
                int(t["product_id"]) if t.get("product_id") is not None else None,
                _to_optional_float(t.get("mark_price")),
                _to_optional_float(t.get("spot_price")),
                close_p,
                _to_optional_float(t.get("high")),
                _to_optional_float(t.get("low")),
                vol_usd,
                oi_usd,
                fr_pct,
                change_pct,
                json.dumps(t),
                now_iso,
            ),
        )


def _replace_wallet_balances(conn: sqlite3.Connection, balances: list[dict[str, Any]], now_iso: str) -> None:
    conn.execute("DELETE FROM wallet_balances")
    for b in balances:
        asset_id = b.get("asset_id")
        if asset_id is None:
            continue
        conn.execute(
            """
            INSERT INTO wallet_balances (
                asset_id, asset_symbol, balance, available_balance,
                order_margin, position_margin, raw_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                int(asset_id),
                str(b.get("asset_symbol") or ""),
                _to_float(b.get("balance")),
                _to_float(b.get("available_balance")),
                _to_float(b.get("order_margin")),
                _to_float(b.get("position_margin")),
                json.dumps(b),
                now_iso,
            ),
        )


def _replace_positions(conn: sqlite3.Connection, positions: list[dict[str, Any]], now_iso: str) -> None:
    conn.execute("DELETE FROM positions")
    for pos in positions:
        pid = pos.get("product_id")
        size = _to_float(pos.get("size"))
        if pid is None or abs(size) < 1e-12:
            continue
        prod = pos.get("product") if isinstance(pos.get("product"), dict) else {}
        symbol = str(pos.get("product_symbol") or prod.get("symbol") or "")
        conn.execute(
            """
            INSERT INTO positions (
                product_id, product_symbol, size, entry_price, mark_price,
                liquidation_price, margin, margin_mode, leverage,
                realized_pnl, realized_funding, unrealized_pnl, raw_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                int(pid),
                symbol,
                size,
                _to_float(pos.get("entry_price")),
                _to_float(pos.get("mark_price")),
                _to_optional_float(pos.get("liquidation_price")),
                _to_float(pos.get("margin")),
                str(pos.get("margin_mode") or "isolated"),
                _to_float(pos.get("leverage"), 1.0),
                _to_float(pos.get("realized_pnl")),
                _to_float(pos.get("realized_funding")),
                _to_float(pos.get("unrealized_pnl")),
                json.dumps(pos),
                str(pos.get("updated_at") or now_iso),
            ),
        )


def _upsert_wallet_transactions(conn: sqlite3.Connection, txs: list[dict[str, Any]]) -> None:
    for tx in txs:
        tx_id = tx.get("id") or tx.get("uuid")
        if tx_id is None:
            continue
        conn.execute(
            """
            INSERT INTO wallet_transactions (
                id, asset_id, asset_symbol, transaction_type, amount,
                balance_after, product_id, created_at, raw_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                transaction_type=excluded.transaction_type,
                amount=excluded.amount,
                balance_after=excluded.balance_after,
                raw_json=excluded.raw_json
            """,
            (
                str(tx_id),
                int(tx["asset_id"]) if tx.get("asset_id") is not None else None,
                str(tx.get("asset_symbol") or _extract_symbol(tx.get("asset")) or ""),
                str(tx.get("transaction_type") or "unknown"),
                _to_float(tx.get("amount")),
                _to_optional_float(tx.get("balance")),
                int(tx["product_id"]) if tx.get("product_id") is not None else None,
                str(tx.get("created_at") or ""),
                json.dumps(tx),
            ),
        )


def _upsert_orders(conn: sqlite3.Connection, orders: list[dict[str, Any]]) -> None:
    for o in orders:
        oid = o.get("id")
        if oid is None:
            continue
        conn.execute(
            """
            INSERT INTO orders (
                id, product_id, product_symbol, side, order_type, state,
                size, unfilled_size, executed_size, limit_price, average_fill_price,
                reduce_only, created_at, updated_at, raw_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                state=excluded.state,
                unfilled_size=excluded.unfilled_size,
                executed_size=excluded.executed_size,
                average_fill_price=excluded.average_fill_price,
                updated_at=excluded.updated_at,
                raw_json=excluded.raw_json
            """,
            (
                str(oid),
                int(o["product_id"]) if o.get("product_id") is not None else None,
                str(o.get("product_symbol") or ""),
                str(o.get("side") or ""),
                str(o.get("order_type") or ""),
                str(o.get("state") or ""),
                _to_optional_float(o.get("size")),
                _to_optional_float(o.get("unfilled_size")),
                _to_optional_float(o.get("executed_size")),
                _to_optional_float(o.get("limit_price")),
                _to_optional_float(o.get("average_fill_price")),
                1 if o.get("reduce_only") else 0,
                str(o.get("created_at") or ""),
                str(o.get("updated_at") or ""),
                json.dumps(o),
            ),
        )


def _upsert_fills(conn: sqlite3.Connection, fills: list[dict[str, Any]]) -> None:
    for f in fills:
        fid = f.get("id")
        if fid is None:
            continue
        conn.execute(
            """
            INSERT INTO fills (
                id, order_id, product_id, product_symbol, side, size, price,
                role, realized_pnl, commission, fill_type, created_at, raw_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                realized_pnl=excluded.realized_pnl,
                commission=excluded.commission,
                raw_json=excluded.raw_json
            """,
            (
                str(fid),
                str(f.get("order_id") or ""),
                int(f["product_id"]) if f.get("product_id") is not None else None,
                str(f.get("product_symbol") or ""),
                str(f.get("side") or ""),
                _to_float(f.get("size")),
                _to_float(f.get("price")),
                str(f.get("role") or ""),
                _to_optional_float(f.get("realized_pnl")),
                _to_optional_float(f.get("commission")),
                str(f.get("fill_type") or "normal"),
                str(f.get("created_at") or ""),
                json.dumps(f),
            ),
        )


def _upsert_candles(
    conn: sqlite3.Connection, symbol: str, resolution: str, bars: list[dict[str, Any]]
) -> None:
    for bar in bars:
        t = bar.get("time")
        if t is None:
            continue
        conn.execute(
            """
            INSERT INTO candles (symbol, resolution, time, open, high, low, close, volume)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(symbol, resolution, time) DO UPDATE SET
                open=excluded.open,
                high=excluded.high,
                low=excluded.low,
                close=excluded.close,
                volume=excluded.volume
            """,
            (
                symbol,
                resolution,
                int(t),
                _to_float(bar.get("open")),
                _to_float(bar.get("high")),
                _to_float(bar.get("low")),
                _to_float(bar.get("close")),
                _to_float(bar.get("volume")),
            ),
        )


def pick_primary_btc_symbol(conn: sqlite3.Connection) -> str | None:
    # Prefer perpetual futures with underlying BTC (e.g. BTCUSD) discovered from /v2/products
    row = conn.execute(
        """
        SELECT symbol FROM products
        WHERE underlying_asset = 'BTC' AND contract_type = 'perpetual_futures'
        ORDER BY CASE WHEN symbol = 'BTCUSD' THEN 0 ELSE 1 END, id ASC
        LIMIT 1
        """
    ).fetchone()
    if row:
        return str(row["symbol"])
    row = conn.execute(
        "SELECT symbol FROM products WHERE underlying_asset = 'BTC' ORDER BY id ASC LIMIT 1"
    ).fetchone()
    return str(row["symbol"]) if row else None


class SyncManager:
    """Orchestrates safe, read-only sync from Delta Exchange India into SQLite."""

    def __init__(self, settings: Settings, client: DeltaReadOnlyClient) -> None:
        self.settings = settings
        self.client = client
        self.last_error: dict[str, Any] | None = None
        self.auth_blocked: bool = False
        self.last_sync_iso: str | None = None
        self.last_public_update_iso: str | None = None
        self.live_fx_rate: float | None = None
        self.live_fx_updated_at: str | None = None
        self._last_fx_fetch_mono: float = 0.0

    async def refresh_live_fx_rate(self, *, force: bool = False) -> float | None:
        now_mono = time.monotonic()
        if not force and self.live_fx_rate is not None and (now_mono - self._last_fx_fetch_mono) < 900:
            return self.live_fx_rate

        try:
            resp = await self.client._client.get("https://open.er-api.com/v6/latest/USD")
            if resp.status_code == 200:
                data = resp.json()
                inr_val = _to_optional_float((data.get("rates") or {}).get("INR"))
                if inr_val and inr_val > 0:
                    self.live_fx_rate = round(inr_val, 4)
                    self.live_fx_updated_at = str(data.get("time_last_update_utc") or _utc_now_iso())
                    self._last_fx_fetch_mono = now_mono
                    now_iso = _utc_now_iso()
                    with get_conn(self.settings.sqlite_db_path) as conn:
                        set_sync_meta(conn, "live_fx_rate", str(self.live_fx_rate), now_iso)
                        set_sync_meta(conn, "live_fx_updated_at", self.live_fx_updated_at, now_iso)
        except Exception:
            # Keep previous cached FX value if transient network issue
            pass
        return self.live_fx_rate

    async def sync_public_market_data(self) -> str | None:
        now_iso = _utc_now_iso()
        await self.refresh_live_fx_rate(force=False)
        products = await self.client.get_products()
        btc_tickers = await self.client.get_tickers(underlying_asset_symbols="BTC")

        with get_conn(self.settings.sqlite_db_path) as conn:
            _upsert_products(conn, products, now_iso)
            _upsert_tickers(conn, btc_tickers, now_iso)
            primary_symbol = pick_primary_btc_symbol(conn)
            set_sync_meta(conn, "last_public_sync_iso", now_iso, now_iso)
            if primary_symbol:
                set_sync_meta(conn, "primary_btc_symbol", primary_symbol, now_iso)

        if primary_symbol:
            end_sec = int(time.time())
            start_sec = end_sec - (10 * 24 * 3600)
            bars = await self.client.get_candles(
                symbol=primary_symbol,
                resolution="15m",
                start_sec=start_sec,
                end_sec=end_sec,
            )
            with get_conn(self.settings.sqlite_db_path) as conn:
                _upsert_candles(conn, primary_symbol, "15m", bars)

        self.last_public_update_iso = now_iso
        return primary_symbol

    async def sync_private_account_data(self) -> dict[str, Any]:
        """
        Syncs wallet balances, transactions, margined positions, active orders,
        order history, and fills. Stops immediately if Delta refuses Read Data key.
        """
        now_iso = _utc_now_iso()
        balances = await self.client.get_wallet_balances()
        positions = await self.client.get_positions_margined()
        active_orders = await self.client.get_active_orders()
        orders_history = await self.client.get_orders_history(max_pages=20)
        fills = await self.client.get_fills(max_pages=40)
        transactions = await self.client.get_wallet_transactions(max_pages=20)

        with get_conn(self.settings.sqlite_db_path) as conn:
            _replace_wallet_balances(conn, balances, now_iso)
            _replace_positions(conn, positions, now_iso)
            _upsert_orders(conn, active_orders + orders_history)
            _upsert_fills(conn, fills)
            _upsert_wallet_transactions(conn, transactions)
            set_sync_meta(conn, "last_private_sync_iso", now_iso, now_iso)
            set_sync_meta(conn, "last_error_json", "", now_iso)

        self.last_sync_iso = now_iso
        self.last_error = None
        self.auth_blocked = False

        return {
            "balancesCount": len(balances),
            "positionsCount": len([p for p in positions if _to_float(p.get("size")) != 0]),
            "activeOrdersCount": len(active_orders),
            "ordersHistoryCount": len(orders_history),
            "fillsCount": len(fills),
            "transactionsCount": len(transactions),
            "syncedAt": now_iso,
        }

    async def run_full_sync(self, *, force: bool = False) -> dict[str, Any]:
        if force:
            self.auth_blocked = False
            self.last_error = None

        now_iso = _utc_now_iso()
        result: dict[str, Any] = {"ok": False, "publicSynced": False, "privateSynced": False}

        try:
            primary_symbol = await self.sync_public_market_data()
            result["publicSynced"] = True
            result["primarySymbol"] = primary_symbol
        except DeltaApiError as exc:
            self.last_error = exc.to_dict()
            with get_conn(self.settings.sqlite_db_path) as conn:
                set_sync_meta(conn, "last_error_json", json.dumps(self.last_error), now_iso)
            result["error"] = self.last_error
            return result

        if self.auth_blocked and not force:
            result["error"] = self.last_error
            return result

        try:
            private_stats = await self.sync_private_account_data()
            result["privateSynced"] = True
            result["privateStats"] = private_stats
            result["ok"] = True
            return result
        except DeltaApiError as exc:
            self.last_error = exc.to_dict()
            if exc.is_permission_or_auth_error:
                self.auth_blocked = True
            with get_conn(self.settings.sqlite_db_path) as conn:
                set_sync_meta(conn, "last_error_json", json.dumps(self.last_error), now_iso)
            result["error"] = self.last_error
            return result
