from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import Settings, load_settings
from .db import get_conn, get_sync_meta, init_db
from .delta_client import DeltaApiError, DeltaReadOnlyClient
from .sync_service import SyncManager, pick_primary_btc_symbol
from .trade_reconstructor import (
    build_equity_curve_from_trades,
    reconstruct_trades_from_db,
)
from .ws_bridge import LiveStreamHub


class JournalUpdateBody(BaseModel):
    notes: str = ""
    tags: list[str] = Field(default_factory=list)
    mistakes: list[str] = Field(default_factory=list)
    disciplineScore: int = Field(default=4, ge=1, le=5)


class MonthlyNoteBody(BaseModel):
    note: str = ""


class PreferenceBody(BaseModel):
    value: Any


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _build_snapshot(settings: Settings, hub: LiveStreamHub) -> dict[str, Any]:
    with get_conn(settings.sqlite_db_path) as conn:
        meta = get_sync_meta(conn)
        primary_symbol = meta.get("primary_btc_symbol") or pick_primary_btc_symbol(conn)

        # Product specs for primary symbol & all products map
        prod_row = (
            conn.execute("SELECT * FROM products WHERE symbol = ? LIMIT 1", (primary_symbol,)).fetchone()
            if primary_symbol
            else None
        )
        products_rows = conn.execute("SELECT * FROM products").fetchall()
        products_by_id = {int(r["id"]): dict(r) for r in products_rows}

        ticker_row = (
            conn.execute("SELECT * FROM tickers WHERE symbol = ? LIMIT 1", (primary_symbol,)).fetchone()
            if primary_symbol
            else None
        )

        ticker_obj: dict[str, Any] | None = None
        if ticker_row:
            ticker_obj = {
                "symbol": ticker_row["symbol"],
                "markPrice": ticker_row["mark_price"] or 0.0,
                "spotPrice": ticker_row["spot_price"] or 0.0,
                "lastPrice": ticker_row["last_price"] or ticker_row["mark_price"] or 0.0,
                "change24hPct": ticker_row["change_24h_pct"] or 0.0,
                "high24h": ticker_row["high"] or 0.0,
                "low24h": ticker_row["low"] or 0.0,
                "volume24hUsd": ticker_row["volume"] or 0.0,
                "fundingRatePct": ticker_row["funding_rate"] or 0.0,
                "openInterestUsd": ticker_row["open_interest"] or 0.0,
                "contractValue": float(prod_row["contract_value"]) if prod_row else 0.0,
                "contractUnitCurrency": str(prod_row["contract_unit_currency"]) if prod_row else "",
                "settlingAsset": str(prod_row["settling_asset"] or "") if prod_row else "",
                "quotingAsset": str(prod_row["quoting_asset"] or "") if prod_row else "",
            }

        settling_symbol = str(prod_row["settling_asset"] or "") if prod_row else ""
        balances_rows = conn.execute(
            """
            SELECT * FROM wallet_balances
            ORDER BY CASE WHEN asset_symbol = ? THEN 0 ELSE 1 END, balance DESC, asset_id ASC
            """,
            (settling_symbol,),
        ).fetchall()
        wallet_balances = [
            {
                "assetId": int(r["asset_id"]),
                "assetSymbol": str(r["asset_symbol"]),
                "balance": float(r["balance"]),
                "availableBalance": float(r["available_balance"]),
                "orderMargin": float(r["order_margin"]),
                "positionMargin": float(r["position_margin"]),
            }
            for r in balances_rows
        ]

        tx_rows = conn.execute(
            "SELECT * FROM wallet_transactions ORDER BY created_at DESC LIMIT 200"
        ).fetchall()
        wallet_transactions = [
            {
                "id": str(r["id"]),
                "transactionType": str(r["transaction_type"]),
                "amountUsd": float(r["amount"]),
                "assetSymbol": str(r["asset_symbol"] or ""),
                "createdAt": str(r["created_at"]),
            }
            for r in tx_rows
        ]

        pos_rows = conn.execute("SELECT * FROM positions").fetchall()
        positions = []
        for r in pos_rows:
            pid = int(r["product_id"])
            prod = products_by_id.get(pid)
            size_signed = float(r["size"])
            c_val = float(prod["contract_value"]) if prod else 0.0
            c_unit = str(prod["contract_unit_currency"]) if prod else ""
            # Use live ticker mark price if available for same symbol
            live_mark = float(r["mark_price"])
            if ticker_obj and r["product_symbol"] == ticker_obj["symbol"] and ticker_obj["markPrice"]:
                live_mark = float(ticker_obj["markPrice"])

            positions.append(
                {
                    "id": pid,
                    "productId": pid,
                    "productSymbol": str(r["product_symbol"]),
                    "side": "long" if size_signed >= 0 else "short",
                    "sizeContracts": abs(size_signed),
                    "contractValue": c_val,
                    "contractUnitCurrency": c_unit,
                    "entryPrice": float(r["entry_price"]),
                    "markPrice": live_mark,
                    "liquidationPrice": float(r["liquidation_price"])
                    if r["liquidation_price"] is not None
                    else None,
                    "margin": float(r["margin"]),
                    "marginMode": str(r["margin_mode"]),
                    "leverage": float(r["leverage"]),
                    "realizedPnl": float(r["realized_pnl"]),
                    "realizedFunding": float(r["realized_funding"]),
                    "unrealizedPnl": float(r["unrealized_pnl"]),
                    "updatedAt": str(r["updated_at"]),
                }
            )

        trades = reconstruct_trades_from_db(conn)

        # Compute capital basis from actual deposit/withdrawal transactions (excluding P&L!)
        net_deposits = 0.0
        has_deposit_tx = False
        for tx in conn.execute("SELECT transaction_type, amount FROM wallet_transactions").fetchall():
            ttype = str(tx["transaction_type"]).lower()
            amt = float(tx["amount"])
            if ttype in ("deposit", "external_deposit", "fund_deposit", "fund_wallet_deposit"):
                net_deposits += amt
                has_deposit_tx = True
            elif ttype in ("withdrawal", "fund_withdrawal", "fund_wallet_withdrawal"):
                net_deposits -= abs(amt)
                has_deposit_tx = True

        total_wallet = sum(b["balance"] for b in wallet_balances)
        total_realized_net = sum(float(t["netPnlUsd"]) for t in trades)
        if has_deposit_tx and net_deposits > 0:
            starting_capital = round(net_deposits, 2)
        elif total_wallet > 0:
            starting_capital = round(max(total_wallet - total_realized_net, 0.0), 2)
        else:
            starting_capital = 0.0

        equity_curve = build_equity_curve_from_trades(trades, starting_capital)

        candle_rows = (
            conn.execute(
                """
                SELECT time, open, high, low, close, volume
                FROM candles
                WHERE symbol = ? AND resolution = '15m'
                ORDER BY time ASC
                """,
                (primary_symbol,),
            ).fetchall()
            if primary_symbol
            else []
        )
        candles = [
            {
                "time": int(r["time"]),
                "open": float(r["open"]),
                "high": float(r["high"]),
                "low": float(r["low"]),
                "close": float(r["close"]),
                "volume": float(r["volume"]),
            }
            for r in candle_rows
        ]

        notes_rows = conn.execute("SELECT month_key, note FROM monthly_notes").fetchall()
        monthly_notes = {str(r["month_key"]): str(r["note"]) for r in notes_rows}

        pref_rows = conn.execute("SELECT key, value_json FROM user_preferences").fetchall()
        preferences = {str(r["key"]): json.loads(r["value_json"]) for r in pref_rows}

    return {
        "status": hub.get_status_payload(),
        "primarySymbol": primary_symbol,
        "startingCapitalUsd": starting_capital,
        "ticker": ticker_obj,
        "walletBalances": wallet_balances,
        "walletTransactions": wallet_transactions,
        "positions": positions,
        "trades": trades,
        "candles": candles,
        "equityCurve": equity_curve,
        "monthlyNotes": monthly_notes,
        "preferences": preferences,
    }


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or load_settings()
    init_db(settings.sqlite_db_path)

    client = DeltaReadOnlyClient(settings)
    sync_manager = SyncManager(settings, client)
    hub = LiveStreamHub(settings, sync_manager)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        # Initial sync on startup (non-fatal if credentials missing or refused)
        await sync_manager.run_full_sync(force=False)
        hub.start()
        try:
            yield
        finally:
            await hub.stop()
            await client.close()

    app = FastAPI(
        title="BTC Command Center API (Read-Only)",
        version="2.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
        ],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    async def health() -> dict[str, Any]:
        return {"ok": True, "readOnly": True, "localhostOnly": True}

    @app.get("/api/status")
    async def status() -> dict[str, Any]:
        return hub.get_status_payload()

    @app.get("/api/snapshot")
    async def snapshot() -> dict[str, Any]:
        return _build_snapshot(settings, hub)

    @app.post("/api/sync")
    async def trigger_sync() -> dict[str, Any]:
        # Reload .env on explicit sync in case user just updated backend/.env
        fresh = load_settings()
        client._settings = fresh
        sync_manager.settings = fresh
        hub.settings = fresh
        hub.ws_error = None

        res = await sync_manager.run_full_sync(force=True)
        await hub.broadcast({"type": "sync_completed", "payload": res})
        await hub._broadcast_status()
        return {"sync": res, "snapshot": _build_snapshot(fresh, hub)}

    @app.get("/api/candles")
    async def get_candles(
        symbol: str = Query(...),
        resolution: str = Query(default="15m"),
        days: int = Query(default=10, ge=1, le=90),
    ) -> dict[str, Any]:
        import time as _time

        end_sec = int(_time.time())
        start_sec = end_sec - (days * 86400)
        try:
            bars = await client.get_candles(
                symbol=symbol,
                resolution=resolution,
                start_sec=start_sec,
                end_sec=end_sec,
            )
            from .sync_service import _upsert_candles

            with get_conn(settings.sqlite_db_path) as conn:
                _upsert_candles(conn, symbol, resolution, bars)
            bars_sorted = sorted(bars, key=lambda b: int(b["time"]))
            return {"symbol": symbol, "resolution": resolution, "candles": bars_sorted}
        except DeltaApiError as exc:
            raise HTTPException(status_code=exc.status_code or 502, detail=exc.to_dict()) from exc

    @app.put("/api/journal/{trade_id}")
    async def save_journal(trade_id: str, body: JournalUpdateBody) -> dict[str, Any]:
        now_iso = _utc_now_iso()
        with get_conn(settings.sqlite_db_path) as conn:
            conn.execute(
                """
                INSERT INTO trade_journal (trade_id, notes, tags_json, mistakes_json, discipline_score, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(trade_id) DO UPDATE SET
                    notes=excluded.notes,
                    tags_json=excluded.tags_json,
                    mistakes_json=excluded.mistakes_json,
                    discipline_score=excluded.discipline_score,
                    updated_at=excluded.updated_at
                """,
                (
                    trade_id,
                    body.notes,
                    json.dumps(body.tags),
                    json.dumps(body.mistakes),
                    body.disciplineScore,
                    now_iso,
                ),
            )
        return {
            "tradeId": trade_id,
            "notes": body.notes,
            "tags": body.tags,
            "mistakes": body.mistakes,
            "disciplineScore": body.disciplineScore,
            "updatedAt": now_iso,
        }

    @app.put("/api/monthly-notes/{month_key}")
    async def save_monthly_note(month_key: str, body: MonthlyNoteBody) -> dict[str, Any]:
        now_iso = _utc_now_iso()
        with get_conn(settings.sqlite_db_path) as conn:
            conn.execute(
                """
                INSERT INTO monthly_notes (month_key, note, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(month_key) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at
                """,
                (month_key, body.note, now_iso),
            )
        return {"monthKey": month_key, "note": body.note, "updatedAt": now_iso}

    @app.put("/api/preferences/{key}")
    async def save_preference(key: str, body: PreferenceBody) -> dict[str, Any]:
        now_iso = _utc_now_iso()
        with get_conn(settings.sqlite_db_path) as conn:
            conn.execute(
                """
                INSERT INTO user_preferences (key, value_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                """,
                (key, json.dumps(body.value), now_iso),
            )
        if key == "inr_rate_mode":
            if body.value == "live_fx":
                await sync_manager.refresh_live_fx_rate(force=True)
            await hub._broadcast_status()
        return {"key": key, "value": body.value, "updatedAt": now_iso}

    @app.websocket("/ws/stream")
    async def ws_stream(websocket: WebSocket) -> None:
        await websocket.accept()
        hub.register_client(websocket)
        try:
            await websocket.send_text(
                json.dumps({"type": "status", "payload": hub.get_status_payload()})
            )
            while True:
                # Keep socket alive and respond to client pings
                await websocket.receive_text()
        except WebSocketDisconnect:
            hub.unregister_client(websocket)
        except Exception:
            hub.unregister_client(websocket)

    return app


app = create_app()
