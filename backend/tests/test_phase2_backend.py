from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx
import pytest

from app.config import Settings
from app.db import get_conn, init_db
from app.delta_client import DeltaApiError, DeltaReadOnlyClient, build_signature, build_ws_signature
from app.sync_service import SyncManager, _upsert_fills, _upsert_products, _upsert_tickers, _upsert_wallet_transactions
from app.trade_reconstructor import build_equity_curve_from_trades, reconstruct_trades_from_db


def test_hmac_signature_exact_format():
    # Verify Delta signature formula: HMAC-SHA256(secret, method + timestamp + path + query_string + body)
    sig = build_signature(
        secret="test_secret",
        method="GET",
        timestamp="1700000000",
        path="/v2/wallet/balances",
        query_string="?page_size=50",
        body="",
    )
    import hashlib
    import hmac

    expected = hmac.new(
        b"test_secret",
        b"GET1700000000/v2/wallet/balances?page_size=50",
        hashlib.sha256,
    ).hexdigest()
    assert sig == expected


def test_ws_signature_exact_format():
    sig = build_ws_signature("test_secret", "1700000000")
    assert sig == build_signature("test_secret", "GET", "1700000000", "/live", "", "")


def test_client_is_strictly_read_only():
    methods = [m for m in dir(DeltaReadOnlyClient) if not m.startswith("_")]
    for forbidden in ("post", "put", "delete", "place_order", "cancel_order", "edit_order", "withdraw"):
        assert forbidden not in methods


def test_read_data_refusal_stops_and_surfaces_error(tmp_path: Path):
    db_path = tmp_path / "test.db"
    init_db(db_path)

    settings = Settings(
        delta_api_key="dummy_key",
        delta_api_secret="dummy_secret",
        delta_base_url="https://api.india.delta.exchange",
        delta_ws_url="wss://socket.india.delta.exchange",
        delta_user_agent="test-agent",
        usd_to_inr_rate=85.0,
        auto_sync_interval_seconds=120,
        sqlite_db_path=db_path,
        api_host="127.0.0.1",
        api_port=8000,
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        if request.url.path == "/v2/products":
            return httpx.Response(200, json={"success": True, "result": [{"id": 27, "symbol": "BTCUSD", "contract_type": "perpetual_futures", "contract_value": "0.001", "contract_unit_currency": "BTC", "underlying_asset": {"symbol": "BTC"}}]})
        if request.url.path == "/v2/tickers":
            return httpx.Response(200, json={"success": True, "result": []})
        if request.url.path == "/v2/history/candles":
            return httpx.Response(200, json={"success": True, "result": []})
        if request.url.path == "/v2/wallet/balances":
            return httpx.Response(
                403,
                json={"success": False, "error": {"code": "permission_denied", "message": "API key lacks permission"}},
            )
        return httpx.Response(500, json={"error": "unexpected call after refusal"})

    client = DeltaReadOnlyClient(settings)
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    manager = SyncManager(settings, client)

    result = asyncio.run(manager.run_full_sync())
    assert result["ok"] is False
    assert result["privateSynced"] is False
    assert manager.auth_blocked is True
    assert manager.last_error is not None
    assert "permission_denied" in manager.last_error["message"]

    # Subsequent non-forced sync must NOT hit private endpoints while auth_blocked is True
    result2 = asyncio.run(manager.run_full_sync(force=False))
    assert result2["privateSynced"] is False

    asyncio.run(client.close())


def test_reconstruct_trades_excludes_deposits_and_no_double_counting(tmp_path: Path):
    db_path = tmp_path / "pnl.db"
    init_db(db_path)
    with get_conn(db_path) as conn:
        _upsert_products(
            conn,
            [
                {
                    "id": 27,
                    "symbol": "BTCUSD",
                    "contract_type": "perpetual_futures",
                    "contract_value": "0.001",
                    "contract_unit_currency": "BTC",
                    "underlying_asset": {"symbol": "BTC"},
                    "settling_asset": {"symbol": "USD"},
                    "quoting_asset": {"symbol": "USD"},
                }
            ],
            "2026-12-17T00:00:00Z",
        )
        _upsert_fills(
            conn,
            [
                {
                    "id": 1001,
                    "order_id": "O1",
                    "product_id": 27,
                    "product_symbol": "BTCUSD",
                    "side": "buy",
                    "size": 100,
                    "price": "90000",
                    "role": "maker",
                    "realized_pnl": "0",
                    "commission": "1.80",
                    "created_at": "2026-12-17T01:00:00Z",
                },
                {
                    "id": 1002,
                    "order_id": "O2",
                    "product_id": 27,
                    "product_symbol": "BTCUSD",
                    "side": "sell",
                    "size": 100,
                    "price": "92000",
                    "role": "taker",
                    "realized_pnl": "200.00",
                    "commission": "4.60",
                    "created_at": "2026-12-17T05:00:00Z",
                },
            ],
        )
        _upsert_wallet_transactions(
            conn,
            [
                {
                    "id": "dep-1",
                    "asset_id": 5,
                    "asset_symbol": "USD",
                    "transaction_type": "deposit",
                    "amount": "1000.0",
                    "created_at": "2026-12-16T10:00:00Z",
                },
                {
                    "uuid": "fund-uuid-1",
                    "asset_id": 14,
                    "asset_symbol": "USD",
                    "transaction_type": "funding",
                    "amount": "-0.60",
                    "product_id": 27,
                    "created_at": "2026-12-17T03:00:00Z",
                },
            ],
        )
        trades = reconstruct_trades_from_db(conn)
        assert len(trades) == 1
        t = trades[0]
        assert t["grossPnlUsd"] == 200.0
        assert t["feesUsd"] == 6.4  # 1.80 + 4.60 counted once
        assert t["fundingUsd"] == -0.6  # counted once
        assert t["netPnlUsd"] == 193.0  # 200 - 6.4 - 0.6

        curve = build_equity_curve_from_trades(trades, starting_capital_usd=1000.0)
        assert len(curve) == 1
        assert curve[0]["cumulativePnlUsd"] == 193.0
        assert curve[0]["equityUsd"] == 1193.0  # deposit not added as PnL


def test_ticker_percentage_fields_not_rescaled(tmp_path: Path):
    db_path = tmp_path / "ticker.db"
    init_db(db_path)
    with get_conn(db_path) as conn:
        _upsert_tickers(
            conn,
            [
                {
                    "symbol": "BTCUSD",
                    "product_id": 27,
                    "mark_price": "74500.5",
                    "spot_price": "74480.0",
                    "close": "74510.0",
                    "funding_rate": "0.0031",
                    "mark_change_24h": "5.4648",
                }
            ],
            "2026-12-17T00:00:00Z",
        )
        row = conn.execute("SELECT * FROM tickers WHERE symbol = 'BTCUSD'").fetchone()
        assert row["funding_rate"] == pytest.approx(0.0031)
        assert row["change_24h_pct"] == pytest.approx(5.4648)


def test_clock_offset_syncs_from_server_date_header(tmp_path: Path):
    db_path = tmp_path / "clock.db"
    init_db(db_path)
    settings = Settings(
        delta_api_key="dummy",
        delta_api_secret="dummy",
        delta_base_url="https://api.india.delta.exchange",
        delta_ws_url="wss://socket.india.delta.exchange",
        delta_user_agent="test",
        usd_to_inr_rate=85.0,
        auto_sync_interval_seconds=120,
        sqlite_db_path=db_path,
        api_host="127.0.0.1",
        api_port=8000,
    )

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"Date": "Thu, 17 Dec 2026 19:00:00 GMT"},
            json={"success": True, "result": []},
        )

    client = DeltaReadOnlyClient(settings)
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    asyncio.run(client.get_products())
    ts = int(client.current_timestamp_str())
    # Should reflect server header GMT time (~1797534000) rather than drifted wall clock
    assert abs(ts - 1797534000) <= 2
    asyncio.run(client.close())


def test_live_fx_rate_fetch_and_cache(tmp_path: Path):
    db_path = tmp_path / "fx.db"
    init_db(db_path)
    settings = Settings(
        delta_api_key="dummy",
        delta_api_secret="dummy",
        delta_base_url="https://api.india.delta.exchange",
        delta_ws_url="wss://socket.india.delta.exchange",
        delta_user_agent="test",
        usd_to_inr_rate=85.0,
        auto_sync_interval_seconds=120,
        sqlite_db_path=db_path,
        api_host="127.0.0.1",
        api_port=8000,
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if "open.er-api.com" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "result": "success",
                    "time_last_update_utc": "Thu, 17 Dec 2026 00:00:00 +0000",
                    "rates": {"INR": 92.213571},
                },
            )
        return httpx.Response(404)

    client = DeltaReadOnlyClient(settings)
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    manager = SyncManager(settings, client)

    rate = asyncio.run(manager.refresh_live_fx_rate(force=True))
    assert rate == pytest.approx(92.2136)
    with get_conn(db_path) as conn:
        saved = conn.execute("SELECT value FROM sync_state WHERE key = 'live_fx_rate'").fetchone()
        assert saved is not None and float(saved["value"]) == pytest.approx(92.2136)
    asyncio.run(client.close())
