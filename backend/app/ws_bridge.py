from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket
import websockets

from .config import Settings
from .db import get_conn
from .delta_client import DeltaApiError, build_ws_signature
from .sync_service import SyncManager, pick_primary_btc_symbol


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


class LiveStreamHub:
    """
    Manages the Delta Exchange India WebSocket connection (public ticker + private
    key-auth channels), periodic rate-limit-safe fallback polling, and broadcasts
    live snapshots to local browser WebSocket clients.
    """

    def __init__(self, settings: Settings, sync_manager: SyncManager) -> None:
        self.settings = settings
        self.sync_manager = sync_manager
        self.clients: set[WebSocket] = set()
        self.connection_status: str = "reconnecting"  # live | reconnecting | offline
        self.last_live_update_iso: str | None = None
        self.last_ws_message_monotonic: float = 0.0
        self.private_ws_authenticated: bool = False
        self.ws_error: str | None = None
        self._stop_event = asyncio.Event()
        self._tasks: list[asyncio.Task[Any]] = []

    def start(self) -> None:
        self._stop_event.clear()
        self._tasks = [
            asyncio.create_task(self._delta_ws_loop(), name="delta-ws-loop"),
            asyncio.create_task(self._periodic_sync_loop(), name="periodic-sync-loop"),
            asyncio.create_task(self._freshness_watchdog_loop(), name="freshness-watchdog"),
        ]

    async def stop(self) -> None:
        self._stop_event.set()
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()
        self.connection_status = "offline"

    def register_client(self, ws: WebSocket) -> None:
        self.clients.add(ws)

    def unregister_client(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def broadcast(self, message: dict[str, Any]) -> None:
        if not self.clients:
            return
        payload = json.dumps(message)
        stale: list[WebSocket] = []
        for ws in list(self.clients):
            try:
                await ws.send_text(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.clients.discard(ws)

    def _get_effective_inr_info(self) -> dict[str, Any]:
        mode = "live_fx"
        with get_conn(self.settings.sqlite_db_path) as conn:
            row = conn.execute(
                "SELECT value_json FROM user_preferences WHERE key = 'inr_rate_mode'"
            ).fetchone()
            if row:
                try:
                    parsed = json.loads(row["value_json"])
                    if parsed in ("live_fx", "delta_fixed"):
                        mode = parsed
                except Exception:
                    pass
            live_fx = self.sync_manager.live_fx_rate
            live_fx_at = self.sync_manager.live_fx_updated_at
            if live_fx is None:
                meta_fx = conn.execute(
                    "SELECT value FROM sync_state WHERE key = 'live_fx_rate'"
                ).fetchone()
                meta_at = conn.execute(
                    "SELECT value FROM sync_state WHERE key = 'live_fx_updated_at'"
                ).fetchone()
                if meta_fx:
                    live_fx = _to_optional_float(meta_fx["value"])
                if meta_at:
                    live_fx_at = str(meta_at["value"])

        platform_rate = self.settings.usd_to_inr_rate
        effective_rate = (
            live_fx if (mode == "live_fx" and live_fx is not None and live_fx > 0) else platform_rate
        )
        return {
            "usdToInrRate": effective_rate,
            "inrRateMode": mode,
            "liveFxRate": live_fx,
            "liveFxUpdatedAt": live_fx_at,
            "deltaPlatformInrRate": platform_rate,
        }

    def get_status_payload(self) -> dict[str, Any]:
        inr_info = self._get_effective_inr_info()
        return {
            "connectionStatus": self.connection_status,
            "hasCredentials": self.settings.has_credentials,
            "authBlocked": self.sync_manager.auth_blocked,
            "privateWsAuthenticated": self.private_ws_authenticated,
            "lastError": self.sync_manager.last_error
            or ({"message": self.ws_error} if self.ws_error else None),
            "lastSyncIso": self.sync_manager.last_sync_iso,
            "lastLiveUpdateIso": self.last_live_update_iso,
            **inr_info,
            "exchangeName": "Delta Exchange India",
        }

    async def _broadcast_status(self) -> None:
        await self.broadcast({"type": "status", "payload": self.get_status_payload()})

    async def _freshness_watchdog_loop(self) -> None:
        """
        Never claim data is 'live' if no fresh message arrived recently.
        """
        while not self._stop_event.is_set():
            await asyncio.sleep(5)
            if self.connection_status == "live":
                age = time.monotonic() - self.last_ws_message_monotonic
                if age > 25.0:
                    self.connection_status = "reconnecting"
                    await self._broadcast_status()

    async def _periodic_sync_loop(self) -> None:
        """
        Auto-syncs private account state & trades every AUTO_SYNC_INTERVAL_SECONDS,
        plus refreshes live positions/balances every 12s when private WS is unavailable.
        """
        last_full_sync = time.monotonic()
        while not self._stop_event.is_set():
            await asyncio.sleep(12)
            now_mono = time.monotonic()

            if now_mono - last_full_sync >= self.settings.auto_sync_interval_seconds:
                last_full_sync = now_mono
                res = await self.sync_manager.run_full_sync(force=False)
                await self.broadcast({"type": "sync_completed", "payload": res})
                await self._broadcast_status()
                continue

            # Gentle rate-limit-safe poll for open positions & balances if private WS is not active
            if (
                self.settings.has_credentials
                and not self.sync_manager.auth_blocked
                and not self.private_ws_authenticated
            ):
                try:
                    balances = await self.sync_manager.client.get_wallet_balances()
                    positions = await self.sync_manager.client.get_positions_margined()
                    now_iso = _utc_now_iso()
                    from .sync_service import _replace_positions, _replace_wallet_balances

                    with get_conn(self.settings.sqlite_db_path) as conn:
                        _replace_wallet_balances(conn, balances, now_iso)
                        _replace_positions(conn, positions, now_iso)

                    self.last_live_update_iso = now_iso
                    await self.broadcast({"type": "account_refresh", "payload": {"updatedAt": now_iso}})
                except DeltaApiError as exc:
                    self.sync_manager.last_error = exc.to_dict()
                    if exc.is_permission_or_auth_error:
                        self.sync_manager.auth_blocked = True
                    await self._broadcast_status()

    async def _delta_ws_loop(self) -> None:
        backoff = 2.0
        while not self._stop_event.is_set():
            self.connection_status = "reconnecting"
            self.private_ws_authenticated = False
            await self._broadcast_status()

            with get_conn(self.settings.sqlite_db_path) as conn:
                primary_symbol = pick_primary_btc_symbol(conn) or "BTCUSD"

            try:
                async with websockets.connect(
                    self.settings.delta_ws_url,
                    ping_interval=20,
                    ping_timeout=10,
                    close_timeout=5,
                ) as ws:
                    backoff = 2.0
                    self.ws_error = None
                    self.connection_status = "live"
                    self.last_ws_message_monotonic = time.monotonic()
                    self.last_live_update_iso = _utc_now_iso()

                    # Subscribe to public v2/ticker
                    await ws.send(
                        json.dumps(
                            {
                                "type": "subscribe",
                                "payload": {
                                    "channels": [
                                        {"name": "v2/ticker", "symbols": [primary_symbol]}
                                    ]
                                },
                            }
                        )
                    )

                    # Authenticate for private channels using Delta-synced timestamp
                    if self.settings.has_credentials and not self.sync_manager.auth_blocked:
                        ts = self.sync_manager.client.current_timestamp_str()
                        sig = build_ws_signature(self.settings.delta_api_secret, ts)
                        await ws.send(
                            json.dumps(
                                {
                                    "type": "key-auth",
                                    "payload": {
                                        "api-key": self.settings.delta_api_key,
                                        "signature": sig,
                                        "timestamp": ts,
                                    },
                                }
                            )
                        )

                    await self._broadcast_status()

                    async for raw_msg in ws:
                        if self._stop_event.is_set():
                            break
                        self.last_ws_message_monotonic = time.monotonic()
                        self.last_live_update_iso = _utc_now_iso()
                        if self.connection_status != "live":
                            self.connection_status = "live"
                            await self._broadcast_status()

                        try:
                            msg = json.loads(raw_msg)
                        except json.JSONDecodeError:
                            continue

                        await self._handle_delta_ws_message(ws, msg)

            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.ws_error = f"Delta WebSocket disconnected: {type(exc).__name__}"
                self.connection_status = "reconnecting"
                self.private_ws_authenticated = False
                await self._broadcast_status()
                await asyncio.sleep(backoff)
                backoff = min(20.0, backoff * 1.8)

    async def _handle_delta_ws_message(self, ws: Any, msg: dict[str, Any]) -> None:
        msg_type = msg.get("type")

        if msg_type == "key-auth":
            if msg.get("success") is True:
                self.private_ws_authenticated = True
                await ws.send(
                    json.dumps(
                        {
                            "type": "subscribe",
                            "payload": {
                                "channels": [
                                    {"name": "positions", "symbols": ["all"]},
                                    {"name": "margins", "symbols": ["all"]},
                                    {"name": "orders", "symbols": ["all"]},
                                    {"name": "user_trades", "symbols": ["all"]},
                                ]
                            },
                        }
                    )
                )
                await self._broadcast_status()
            else:
                self.private_ws_authenticated = False
                err_msg = str(msg.get("message") or msg)
                self.ws_error = f"Delta WebSocket key-auth rejected: {err_msg}"
                if "ip_not_whitelisted" in err_msg.lower() or "permission" in err_msg.lower():
                    self.sync_manager.auth_blocked = True
                await self._broadcast_status()
            return

        if msg_type == "v2/ticker":
            sym = msg.get("symbol")
            if not sym:
                return
            now_iso = _utc_now_iso()
            mark_p = _to_optional_float(msg.get("mark_price"))
            spot_p = _to_optional_float(msg.get("spot_price"))
            last_p = _to_optional_float(msg.get("close"))
            high_p = _to_optional_float(msg.get("high"))
            low_p = _to_optional_float(msg.get("low"))
            vol = _to_optional_float(msg.get("turnover_usd")) or _to_optional_float(msg.get("volume"))
            oi = _to_optional_float(msg.get("oi_value_usd")) or _to_optional_float(msg.get("open_interest"))
            fr_pct = _to_optional_float(msg.get("funding_rate"))
            change_pct = _to_optional_float(msg.get("mark_change_24h")) or _to_optional_float(msg.get("ltp_change_24h"))

            with get_conn(self.settings.sqlite_db_path) as conn:
                conn.execute(
                    """
                    UPDATE tickers SET
                        mark_price = COALESCE(?, mark_price),
                        spot_price = COALESCE(?, spot_price),
                        last_price = COALESCE(?, last_price),
                        high = COALESCE(?, high),
                        low = COALESCE(?, low),
                        volume = COALESCE(?, volume),
                        open_interest = COALESCE(?, open_interest),
                        funding_rate = COALESCE(?, funding_rate),
                        change_24h_pct = COALESCE(?, change_24h_pct),
                        updated_at = ?
                    WHERE symbol = ?
                    """,
                    (mark_p, spot_p, last_p, high_p, low_p, vol, oi, fr_pct, change_pct, now_iso, sym),
                )

            await self.broadcast(
                {
                    "type": "ticker",
                    "payload": {
                        "symbol": sym,
                        "markPrice": mark_p,
                        "spotPrice": spot_p,
                        "lastPrice": last_p,
                        "high24h": high_p,
                        "low24h": low_p,
                        "volume24h": vol,
                        "openInterest": oi,
                        "fundingRatePct": fr_pct,
                        "change24hPct": change_pct,
                        "updatedAt": now_iso,
                    },
                }
            )
            return

        if msg_type in ("positions", "margins", "user_trades", "orders"):
            # Refresh private snapshot cleanly so SQLite and UI stay consistent
            if msg_type == "user_trades":
                res = await self.sync_manager.run_full_sync(force=False)
                await self.broadcast({"type": "sync_completed", "payload": res})
            else:
                await self.broadcast(
                    {
                        "type": "account_event",
                        "payload": {"channel": msg_type, "updatedAt": _utc_now_iso()},
                    }
                )
