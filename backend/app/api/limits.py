"""Small in-process limits for the single-instance demo service."""

from __future__ import annotations

import math
import threading
import time
from dataclasses import dataclass


@dataclass
class _Bucket:
    tokens: float
    updated: float


class RateLimiter:
    """Token bucket keyed by client host.

    A value of zero or less disables limiting. Capacity equals the configured
    per-minute budget so a short demo burst cannot trip the limiter.
    """

    def __init__(self, per_minute: int, burst: int | None = None) -> None:
        self.rate_per_second = max(0, per_minute) / 60.0
        self.capacity = float(burst if burst is not None else max(1, per_minute))
        self._buckets: dict[str, _Bucket] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        if self.rate_per_second <= 0:
            return True
        now = time.monotonic()
        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                bucket = _Bucket(self.capacity, now)
                self._buckets[key] = bucket
            elapsed = max(0.0, now - bucket.updated)
            bucket.tokens = min(self.capacity, bucket.tokens + elapsed * self.rate_per_second)
            bucket.updated = now
            if bucket.tokens < 1.0:
                return False
            bucket.tokens -= 1.0
            return True

    def retry_after_seconds(self, key: str) -> int:
        if self.rate_per_second <= 0:
            return 0
        with self._lock:
            bucket = self._buckets.get(key)
            missing = 1.0 - (bucket.tokens if bucket else 0.0)
        return max(1, math.ceil(missing / self.rate_per_second))


class ConnectionLimiter:
    """Bound the number of concurrent SSE streams on this process."""

    def __init__(self, limit: int) -> None:
        self.limit = max(0, limit)
        self.active = 0
        self._lock = threading.Lock()

    def try_acquire(self) -> bool:
        if self.limit <= 0:
            return True
        with self._lock:
            if self.active >= self.limit:
                return False
            self.active += 1
            return True

    def release(self) -> None:
        if self.limit <= 0:
            return
        with self._lock:
            self.active = max(0, self.active - 1)
