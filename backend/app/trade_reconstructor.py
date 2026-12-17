from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from typing import Any


def _to_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _parse_iso_ts(iso_str: str) -> float:
    s = iso_str.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(s).timestamp()
    except ValueError:
        return 0.0


def reconstruct_trades_from_db(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    """
    Reconstructs closed trade cycles per product from persisted Delta fills,
    enriched with product specs (contract_value, contract_unit_currency),
    wallet funding transactions (matched once by window & product_id),
    and local trade_journal annotations.

    Never invents missing fields (e.g. leverage is None if not exposed).
    """
    products_rows = conn.execute("SELECT * FROM products").fetchall()
    products_by_id: dict[int, sqlite3.Row] = {r["id"]: r for r in products_rows}

    fills_rows = conn.execute(
        "SELECT * FROM fills ORDER BY created_at ASC, CAST(id AS INTEGER) ASC"
    ).fetchall()

    funding_rows = conn.execute(
        """
        SELECT * FROM wallet_transactions
        WHERE transaction_type IN ('funding', 'perpetual_funding')
        ORDER BY created_at ASC
        """
    ).fetchall()

    journal_rows = conn.execute("SELECT * FROM trade_journal").fetchall()
    journals = {r["trade_id"]: r for r in journal_rows}

    # Group fills by product_id
    fills_by_product: dict[int, list[sqlite3.Row]] = {}
    for fill in fills_rows:
        pid = int(fill["product_id"] or 0)
        fills_by_product.setdefault(pid, []).append(fill)

    trades: list[dict[str, Any]] = []
    used_funding_ids: set[str] = set()

    for pid, p_fills in fills_by_product.items():
        prod = products_by_id.get(pid)
        contract_value = float(prod["contract_value"]) if prod else 0.001
        contract_unit = str(prod["contract_unit_currency"]) if prod else "BTC"

        net_pos = 0.0
        cycle_fills: list[sqlite3.Row] = []
        cycle_side: str | None = None
        entry_qty = 0.0
        entry_notional = 0.0
        exit_qty = 0.0
        exit_notional = 0.0
        total_commission = 0.0
        sum_fill_realized_pnl = 0.0
        has_api_realized_pnl = False

        for fill in p_fills:
            side_str = str(fill["side"]).lower()
            size = abs(_to_float(fill["size"]))
            price = _to_float(fill["price"])
            commission = _to_float(fill["commission"])
            fill_realized = fill["realized_pnl"]

            signed_qty = size if side_str == "buy" else -size
            prev_pos = net_pos

            if abs(prev_pos) < 1e-12:
                # Opening a fresh trade cycle
                cycle_side = "long" if signed_qty > 0 else "short"
                cycle_fills = [fill]
                entry_qty = size
                entry_notional = size * price
                exit_qty = 0.0
                exit_notional = 0.0
                total_commission = commission
                sum_fill_realized_pnl = _to_float(fill_realized) if fill_realized is not None else 0.0
                has_api_realized_pnl = fill_realized is not None
                net_pos = signed_qty
                continue

            cycle_fills.append(fill)
            total_commission += commission
            if fill_realized is not None:
                sum_fill_realized_pnl += _to_float(fill_realized)
                has_api_realized_pnl = True

            same_direction = (prev_pos > 0 and signed_qty > 0) or (prev_pos < 0 and signed_qty < 0)
            if same_direction:
                entry_qty += size
                entry_notional += size * price
                net_pos = prev_pos + signed_qty
            else:
                # Reducing or closing or flipping
                closing_qty = min(abs(prev_pos), size)
                exit_qty += closing_qty
                exit_notional += closing_qty * price
                net_pos = prev_pos + signed_qty

                # If position closed (or flipped past 0), emit closed trade
                if abs(net_pos) < 1e-9 or (prev_pos > 0 and net_pos < 0) or (prev_pos < 0 and net_pos > 0):
                    entry_time = str(cycle_fills[0]["created_at"])
                    exit_time = str(fill["created_at"])
                    avg_entry = entry_notional / entry_qty if entry_qty > 0 else price
                    avg_exit = exit_notional / exit_qty if exit_qty > 0 else price

                    direction = 1.0 if cycle_side == "long" else -1.0
                    computed_gross = (avg_exit - avg_entry) * direction * exit_qty * contract_value
                    gross_pnl = sum_fill_realized_pnl if (has_api_realized_pnl and abs(sum_fill_realized_pnl) > 1e-12) else computed_gross

                    # Match funding payments inside [entry_time, exit_time] without double counting
                    entry_ts = _parse_iso_ts(entry_time)
                    exit_ts = _parse_iso_ts(exit_time)
                    funding_sum = 0.0
                    for ftx in funding_rows:
                        ftx_id = str(ftx["id"])
                        if ftx_id in used_funding_ids:
                            continue
                        ftx_pid = ftx["product_id"]
                        if ftx_pid is not None and int(ftx_pid) != pid:
                            continue
                        ftx_ts = _parse_iso_ts(str(ftx["created_at"]))
                        if entry_ts <= ftx_ts <= exit_ts:
                            funding_sum += _to_float(ftx["amount"])
                            used_funding_ids.add(ftx_id)

                    net_pnl = gross_pnl - total_commission + funding_sum
                    duration_sec = max(0, int(exit_ts - entry_ts))
                    first_id = str(cycle_fills[0]["id"])
                    trade_id = f"TRD-{first_id}"

                    j_row = journals.get(trade_id)
                    journal_obj = None
                    if j_row:
                        journal_obj = {
                            "tradeId": trade_id,
                            "notes": j_row["notes"],
                            "tags": json.loads(j_row["tags_json"]),
                            "mistakes": json.loads(j_row["mistakes_json"]),
                            "disciplineScore": int(j_row["discipline_score"]),
                            "updatedAt": j_row["updated_at"],
                        }

                    trades.append(
                        {
                            "id": trade_id,
                            "symbol": str(fill["product_symbol"] or (prod["symbol"] if prod else "BTCUSD")),
                            "side": cycle_side or "long",
                            "entryTime": entry_time,
                            "exitTime": exit_time,
                            "entryPrice": round(avg_entry, 2),
                            "exitPrice": round(avg_exit, 2),
                            "sizeContracts": round(exit_qty, 4),
                            "contractValue": contract_value,
                            "contractUnitCurrency": contract_unit,
                            "leverage": None,  # Historical fills do not expose leverage directly
                            "grossPnlUsd": round(gross_pnl, 4),
                            "feesUsd": round(total_commission, 4),
                            "fundingUsd": round(funding_sum, 4),
                            "netPnlUsd": round(net_pnl, 4),
                            "holdingDurationSeconds": duration_sec,
                            "fills": [
                                {
                                    "id": int(cf["id"]) if str(cf["id"]).isdigit() else str(cf["id"]),
                                    "orderId": str(cf["order_id"] or ""),
                                    "time": str(cf["created_at"]),
                                    "side": str(cf["side"]).lower(),
                                    "sizeContracts": _to_float(cf["size"]),
                                    "price": _to_float(cf["price"]),
                                    "role": str(cf["role"] or "taker"),
                                    "commissionUsd": _to_float(cf["commission"]),
                                    "fillType": str(cf["fill_type"] or "normal"),
                                }
                                for cf in cycle_fills
                            ],
                            "journal": journal_obj,
                        }
                    )

                    # Handle flip remainder if net_pos crossed zero
                    if abs(net_pos) > 1e-9:
                        rem_qty = abs(net_pos)
                        cycle_side = "long" if net_pos > 0 else "short"
                        cycle_fills = [fill]
                        entry_qty = rem_qty
                        entry_notional = rem_qty * price
                        exit_qty = 0.0
                        exit_notional = 0.0
                        total_commission = 0.0
                        sum_fill_realized_pnl = 0.0
                        has_api_realized_pnl = False
                    else:
                        net_pos = 0.0
                        cycle_fills = []
                        cycle_side = None
                        entry_qty = 0.0
                        entry_notional = 0.0
                        exit_qty = 0.0
                        exit_notional = 0.0
                        total_commission = 0.0
                        sum_fill_realized_pnl = 0.0
                        has_api_realized_pnl = False

    trades.sort(key=lambda t: t["exitTime"], reverse=True)
    return trades


def build_equity_curve_from_trades(
    trades: list[dict[str, Any]],
    starting_capital_usd: float,
) -> list[dict[str, Any]]:
    """
    Daily cumulative equity curve in IST (Asia/Kolkata) computed strictly from
    closed trading P&L (deposits & withdrawals excluded).
    """
    if not trades:
        return []

    ist_offset = timezone.utc
    try:
        from zoneinfo import ZoneInfo

        ist_offset = ZoneInfo("Asia/Kolkata")
    except Exception:
        from datetime import timedelta

        ist_offset = timezone(timedelta(hours=5, minutes=30))

    daily_map: dict[str, float] = {}
    for t in trades:
        ts = _parse_iso_ts(t["exitTime"])
        dt_ist = datetime.fromtimestamp(ts, tz=ist_offset)
        day_key = dt_ist.strftime("%Y-%m-%d")
        daily_map[day_key] = daily_map.get(day_key, 0.0) + float(t["netPnlUsd"])

    sorted_days = sorted(daily_map.keys())
    points: list[dict[str, Any]] = []
    cumulative_pnl = 0.0
    peak_equity = starting_capital_usd

    for day_key in sorted_days:
        daily_pnl = round(daily_map[day_key], 4)
        cumulative_pnl = round(cumulative_pnl + daily_pnl, 4)
        equity_usd = round(starting_capital_usd + cumulative_pnl, 4)
        if equity_usd > peak_equity:
            peak_equity = equity_usd
        dd_pct = round(((peak_equity - equity_usd) / peak_equity) * 100.0, 2) if peak_equity > 0 else 0.0
        dt_day = datetime.strptime(day_key, "%Y-%m-%d").replace(tzinfo=ist_offset)
        points.append(
            {
                "time": day_key,
                "timestamp": int(dt_day.timestamp()),
                "equityUsd": equity_usd,
                "cumulativePnlUsd": cumulative_pnl,
                "dailyPnlUsd": daily_pnl,
                "drawdownPct": dd_pct,
            }
        )
    return points
