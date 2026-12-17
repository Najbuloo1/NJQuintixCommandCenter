from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BACKEND_DIR / ".env"


@dataclass(frozen=True)
class Settings:
    delta_api_key: str
    delta_api_secret: str
    delta_base_url: str
    delta_ws_url: str
    delta_user_agent: str
    usd_to_inr_rate: float
    auto_sync_interval_seconds: int
    sqlite_db_path: Path
    api_host: str
    api_port: int

    @property
    def has_credentials(self) -> bool:
        return bool(self.delta_api_key.strip() and self.delta_api_secret.strip())


def load_settings() -> Settings:
    # Load backend/.env without leaking values into logs or responses
    if ENV_PATH.exists():
        load_dotenv(dotenv_path=ENV_PATH, override=True)

    raw_db = os.getenv("SQLITE_DB_PATH", "data/btc_command_center.db").strip()
    db_path = Path(raw_db)
    if not db_path.is_absolute():
        db_path = BACKEND_DIR / db_path

    raw_host = os.getenv("API_HOST", "127.0.0.1").strip()
    # Enforce localhost-only binding
    if raw_host not in ("127.0.0.1", "localhost", "::1"):
        raw_host = "127.0.0.1"

    return Settings(
        delta_api_key=os.getenv("DELTA_API_KEY", "").strip(),
        delta_api_secret=os.getenv("DELTA_API_SECRET", "").strip(),
        delta_base_url=os.getenv("DELTA_BASE_URL", "https://api.india.delta.exchange")
        .strip()
        .rstrip("/"),
        delta_ws_url=os.getenv("DELTA_WS_URL", "wss://socket.india.delta.exchange").strip(),
        delta_user_agent=os.getenv("DELTA_USER_AGENT", "btc-command-center/1.0").strip(),
        usd_to_inr_rate=float(os.getenv("USD_TO_INR_RATE", "85")),
        auto_sync_interval_seconds=max(
            30, int(os.getenv("AUTO_SYNC_INTERVAL_SECONDS", "120"))
        ),
        sqlite_db_path=db_path,
        api_host=raw_host,
        api_port=int(os.getenv("API_PORT", "8000")),
    )
