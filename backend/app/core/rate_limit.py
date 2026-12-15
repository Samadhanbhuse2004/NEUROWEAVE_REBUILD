"""Small bounded in-process sliding-window limiter for authentication safeguards."""
from __future__ import annotations

import math
import threading
import time
from collections import deque
from collections.abc import Callable


class WindowRateLimiter:
    """Thread-safe sliding-window limiter; use edge/WAF limits for distributed deployments."""

    def __init__(
        self,
        *,
        clock: Callable[[], float] = time.monotonic,
        max_keys: int = 10_000,
    ) -> None:
        self._clock = clock
        self._max_keys = max_keys
        self._attempts: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _prune(bucket: deque[float], now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def retry_after(self, key: str, *, limit: int, window_seconds: int) -> int:
        now = self._clock()
        with self._lock:
            bucket = self._attempts.get(key)
            if not bucket:
                return 0
            self._prune(bucket, now, window_seconds)
            if not bucket:
                self._attempts.pop(key, None)
                return 0
            if len(bucket) < limit:
                return 0
            return max(1, math.ceil(window_seconds - (now - bucket[0])))

    def record_failure(self, key: str, *, limit: int, window_seconds: int) -> None:
        now = self._clock()
        with self._lock:
            bucket = self._attempts.get(key)
            if bucket is None:
                if len(self._attempts) >= self._max_keys:
                    for stale_key, stale_bucket in list(self._attempts.items()):
                        self._prune(stale_bucket, now, window_seconds)
                        if not stale_bucket:
                            self._attempts.pop(stale_key, None)
                    while len(self._attempts) >= self._max_keys:
                        self._attempts.pop(next(iter(self._attempts)))
                bucket = deque()
                self._attempts[key] = bucket
            self._prune(bucket, now, window_seconds)
            if len(bucket) < limit:
                bucket.append(now)

    def clear(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)


login_attempt_limiter = WindowRateLimiter()
