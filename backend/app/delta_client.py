from __future__ import annotations

import asyncio
import hashlib
import hmac
import time
from typing import Any
from urllib.parse import urlencode

import httpx

from .config import Settings


class DeltaApiError(Exception):
    """Structured error raised when Delta API rejects or fails a GET request."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        error_code: str | None = None,
        endpoint: str = "",
        is_permission_or_auth_error: bool = False,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.endpoint = endpoint
        self.is_permission_or_auth_error = is_permission_or_auth_error

    def to_dict(self) -> dict[str, Any]:
        return {
            "message": self.message,
            "status_code": self.status_code,
            "error_code": self.error_code,
            "endpoint": self.endpoint,
            "is_permission_or_auth_error": self.is_permission_or_auth_error,
        }


def build_signature(secret: str, method: str, timestamp: str, path: str, query_string: str, body: str = "") -> str:
    """
    Delta Exchange HMAC-SHA256 signature:
    HMAC_SHA256(secret, method + timestamp + path + query_string + body)
    """
    payload = f"{method}{timestamp}{path}{query_string}{body}"
    return hmac.new(
        secret.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def build_ws_signature(secret: str, timestamp: str) -> str:
    """
    Delta Exchange WebSocket auth signature:
    HMAC_SHA256(secret, 'GET' + timestamp + '/live')
    """
    return build_signature(secret=secret, method="GET", timestamp=timestamp, path="/live", query_string="", body="")


class DeltaReadOnlyClient:
    """
    Strict READ-ONLY client for Delta Exchange India (https://api.india.delta.exchange).

    SAFETY GUARANTEE:
    - Exposes ONLY HTTP GET methods. No POST, PUT, PATCH, or DELETE code exists here.
    - Never logs API keys, secrets, or signatures.
    - Stops immediately on 401/403 Read-Data refusals and returns exact Delta error details.
    """

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=10.0),
            headers={"User-Agent": settings.delta_user_agent},
        )
        self._time_offset_seconds: float = 0.0

    async def close(self) -> None:
        await self._client.aclose()

    def current_timestamp_str(self) -> str:
        return str(int(time.time() + self._time_offset_seconds))

    def _sync_clock_from_response(self, response: httpx.Response) -> None:
        server_date = response.headers.get("Date")
        if not server_date:
            return
        try:
            from email.utils import parsedate_to_datetime

            server_ts = parsedate_to_datetime(server_date).timestamp()
            self._time_offset_seconds = server_ts - time.time()
        except Exception:
            pass

    def _auth_headers(self, path: str, query_string: str) -> dict[str, str]:
        if not self._settings.has_credentials:
            raise DeltaApiError(
                "Missing DELTA_API_KEY or DELTA_API_SECRET in backend/.env.",
                status_code=None,
                error_code="missing_credentials",
                endpoint=path,
                is_permission_or_auth_error=True,
            )

        timestamp = self.current_timestamp_str()
        signature = build_signature(
            secret=self._settings.delta_api_secret,
            method="GET",
            timestamp=timestamp,
            path=path,
            query_string=query_string,
            body="",
        )
        return {
            "api-key": self._settings.delta_api_key,
            "timestamp": timestamp,
            "signature": signature,
            "User-Agent": self._settings.delta_user_agent,
            "Content-Type": "application/json",
        }

    async def _request_get(
        self,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        auth: bool = False,
        max_retries: int = 3,
    ) -> dict[str, Any]:
        clean_params = {k: v for k, v in (params or {}).items() if v is not None}
        query_string = f"?{urlencode(clean_params)}" if clean_params else ""
        url = f"{self._settings.delta_base_url}{path}{query_string}"

        for attempt in range(max_retries):
            headers = (
                self._auth_headers(path, query_string)
                if auth
                else {"User-Agent": self._settings.delta_user_agent}
            )

            try:
                response = await self._client.get(url, headers=headers)
            except httpx.HTTPError as exc:
                if attempt < max_retries - 1:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                raise DeltaApiError(
                    f"Network error contacting Delta Exchange India ({path}): {type(exc).__name__}",
                    endpoint=path,
                ) from exc

            # Keep clock offset synced with Delta server Date header on every response
            self._sync_clock_from_response(response)

            # Retry once immediately if first signed request hit expired_signature due to clock drift
            if (
                response.status_code == 401
                and ("expired_signature" in response.text.lower() or "time window" in response.text.lower())
                and attempt == 0
            ):
                continue

            # Rate limit handling (429 + X-RATE-LIMIT-RESET)
            if response.status_code == 429:
                reset_raw = response.headers.get("X-RATE-LIMIT-RESET")
                wait_sec = 2.0 * (attempt + 1)
                if reset_raw:
                    try:
                        reset_val = float(reset_raw)
                        # Handle milliseconds vs seconds vs delta seconds
                        if reset_val > 1e12:
                            wait_sec = max(1.0, min(15.0, (reset_val / 1000.0) - time.time()))
                        elif reset_val > 1e9:
                            wait_sec = max(1.0, min(15.0, reset_val - time.time()))
                        else:
                            wait_sec = max(1.0, min(15.0, reset_val))
                    except ValueError:
                        pass
                if attempt < max_retries - 1:
                    await asyncio.sleep(wait_sec)
                    continue
                raise DeltaApiError(
                    f"Delta API rate limit reached on {path} (HTTP 429).",
                    status_code=429,
                    error_code="rate_limited",
                    endpoint=path,
                )

            payload: dict[str, Any] = {}
            try:
                payload = response.json()
            except ValueError:
                payload = {}

            if response.status_code in (401, 403):
                err_obj = payload.get("error") if isinstance(payload.get("error"), dict) else {}
                code = str(err_obj.get("code") or payload.get("code") or f"http_{response.status_code}")
                detail = str(
                    err_obj.get("message")
                    or err_obj.get("context")
                    or payload.get("message")
                    or response.text
                    or f"HTTP {response.status_code} from {path}"
                )
                raise DeltaApiError(
                    f"Delta refused GET {path} (HTTP {response.status_code}, code={code}): {detail}",
                    status_code=response.status_code,
                    error_code=code,
                    endpoint=path,
                    is_permission_or_auth_error=True,
                )

            if response.status_code >= 400 or payload.get("success") is False:
                err_obj = payload.get("error") if isinstance(payload.get("error"), dict) else {}
                code = str(err_obj.get("code") or payload.get("code") or f"http_{response.status_code}")
                detail = str(err_obj.get("message") or payload.get("message") or response.text)
                if response.status_code >= 500 and attempt < max_retries - 1:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                raise DeltaApiError(
                    f"Delta error on GET {path} (HTTP {response.status_code}, code={code}): {detail}",
                    status_code=response.status_code,
                    error_code=code,
                    endpoint=path,
                )

            return payload

        raise DeltaApiError(f"Failed GET {path} after retries.", endpoint=path)

    async def _paginate_get(
        self,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        auth: bool = False,
        page_size: int = 50,
        max_pages: int = 50,
    ) -> list[dict[str, Any]]:
        collected: list[dict[str, Any]] = []
        cursor: str | None = None

        for _ in range(max_pages):
            req_params = dict(params or {})
            req_params["page_size"] = page_size
            if cursor:
                req_params["after"] = cursor

            resp = await self._request_get(path, params=req_params, auth=auth)
            batch = resp.get("result") or []
            if isinstance(batch, list):
                collected.extend(batch)

            meta = resp.get("meta") or {}
            next_cursor = meta.get("after") if isinstance(meta, dict) else None
            if not next_cursor or not batch:
                break
            cursor = str(next_cursor)

        return collected

    # --- Public Market Data Endpoints ---

    async def get_products(self) -> list[dict[str, Any]]:
        resp = await self._request_get("/v2/products", auth=False)
        result = resp.get("result") or []
        return result if isinstance(result, list) else []

    async def get_tickers(
        self,
        *,
        contract_types: str | None = None,
        underlying_asset_symbols: str | None = None,
        symbols: str | None = None,
    ) -> list[dict[str, Any]]:
        resp = await self._request_get(
            "/v2/tickers",
            params={
                "contract_types": contract_types,
                "underlying_asset_symbols": underlying_asset_symbols,
                "symbols": symbols,
            },
            auth=False,
        )
        result = resp.get("result") or []
        return result if isinstance(result, list) else []

    async def get_candles(
        self,
        *,
        symbol: str,
        resolution: str,
        start_sec: int,
        end_sec: int,
    ) -> list[dict[str, Any]]:
        resp = await self._request_get(
            "/v2/history/candles",
            params={
                "symbol": symbol,
                "resolution": resolution,
                "start": start_sec,
                "end": end_sec,
            },
            auth=False,
        )
        result = resp.get("result") or []
        return result if isinstance(result, list) else []

    # --- Private Read-Only Account Endpoints ---

    async def get_wallet_balances(self) -> list[dict[str, Any]]:
        resp = await self._request_get("/v2/wallet/balances", auth=True)
        result = resp.get("result") or []
        return result if isinstance(result, list) else []

    async def get_wallet_transactions(self, *, max_pages: int = 20) -> list[dict[str, Any]]:
        return await self._paginate_get(
            "/v2/wallet/transactions",
            auth=True,
            page_size=50,
            max_pages=max_pages,
        )

    async def get_positions_margined(self) -> list[dict[str, Any]]:
        resp = await self._request_get("/v2/positions/margined", auth=True)
        result = resp.get("result") or []
        return result if isinstance(result, list) else []

    async def get_active_orders(self) -> list[dict[str, Any]]:
        return await self._paginate_get(
            "/v2/orders",
            params={"states": "open,pending"},
            auth=True,
            page_size=50,
            max_pages=10,
        )

    async def get_orders_history(self, *, max_pages: int = 20) -> list[dict[str, Any]]:
        return await self._paginate_get(
            "/v2/orders/history",
            auth=True,
            page_size=50,
            max_pages=max_pages,
        )

    async def get_fills(self, *, max_pages: int = 40) -> list[dict[str, Any]]:
        return await self._paginate_get(
            "/v2/fills",
            auth=True,
            page_size=50,
            max_pages=max_pages,
        )
