from __future__ import annotations

import asyncio
import time
from typing import Any
from urllib.parse import urlparse

import httpx

ALLOWED_HOSTS: frozenset[str] = frozenset({"api.openf1.org"})
ALLOWED_PREFIX: str = "/v1/"


def validate_openf1_url(url: str) -> str:
    """Strictly pin OpenF1 requests to HTTPS https://api.openf1.org/v1/... to prevent SSRF."""
    parsed = urlparse(url)
    if parsed.scheme != "https":
        raise ValueError(f"Blocked insecure scheme: {parsed.scheme}")
    if parsed.hostname not in ALLOWED_HOSTS:
        raise ValueError(f"Blocked non-allowlisted host: {parsed.hostname}")
    if not parsed.path.startswith(ALLOWED_PREFIX):
        raise ValueError(f"Blocked non-v1 API path: {parsed.path}")
    return url


class OpenF1Client:
    """Rate-limited, SSRF-pinned async & sync client for OpenF1 v1 historical endpoints."""

    def __init__(self, base_url: str = "https://api.openf1.org/v1", timeout_sec: float = 15.0) -> None:
        self.base_url = base_url.rstrip("/")
        validate_openf1_url(f"{self.base_url}/sessions")
        self.timeout_sec = timeout_sec
        self._last_req_ts = 0.0
        self._min_interval_sec = 0.42  # <= ~2.4 req/s to stay below community limit

    def get_sync(
        self, endpoint: str, params: dict[str, Any] | None = None, raw_query: str | None = None, *, attempts: int = 3
    ) -> list[dict[str, Any]]:
        ep = endpoint.lstrip("/")
        target = validate_openf1_url(f"{self.base_url}/{ep}")
        if raw_query:
            target = f"{target}?{raw_query}"

        for attempt in range(attempts):
            elapsed = time.monotonic() - self._last_req_ts
            if elapsed < self._min_interval_sec:
                time.sleep(self._min_interval_sec - elapsed)
            self._last_req_ts = time.monotonic()

            with httpx.Client(timeout=self.timeout_sec, follow_redirects=False) as client:
                resp = client.get(target, params=None if raw_query else params)
                if resp.status_code == 429:
                    if attempt + 1 < attempts:
                        time.sleep(1.5 * (attempt + 1))
                    continue
                resp.raise_for_status()
                payload = resp.json()
                return payload if isinstance(payload, list) else []
        return []

    async def get_async(
        self, endpoint: str, params: dict[str, Any] | None = None, raw_query: str | None = None
    ) -> list[dict[str, Any]]:
        ep = endpoint.lstrip("/")
        target = validate_openf1_url(f"{self.base_url}/{ep}")
        if raw_query:
            target = f"{target}?{raw_query}"

        for attempt in range(3):
            await asyncio.sleep(self._min_interval_sec)
            async with httpx.AsyncClient(timeout=self.timeout_sec, follow_redirects=False) as client:
                resp = await client.get(target, params=None if raw_query else params)
                if resp.status_code == 429:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                resp.raise_for_status()
                payload = resp.json()
                return payload if isinstance(payload, list) else []
        return []
