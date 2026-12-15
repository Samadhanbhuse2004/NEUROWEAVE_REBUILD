import unittest

from app.core.rate_limit import WindowRateLimiter


class WindowRateLimiterTests(unittest.TestCase):
    def test_limits_after_configured_failure_count(self):
        now = [100.0]
        limiter = WindowRateLimiter(clock=lambda: now[0])
        for _ in range(5):
            self.assertEqual(
                limiter.retry_after("account", limit=5, window_seconds=900), 0
            )
            limiter.record_failure("account", limit=5, window_seconds=900)
        self.assertGreater(
            limiter.retry_after("account", limit=5, window_seconds=900), 0
        )

    def test_window_expiration_allows_retry(self):
        now = [100.0]
        limiter = WindowRateLimiter(clock=lambda: now[0])
        for _ in range(5):
            limiter.record_failure("account", limit=5, window_seconds=900)
        now[0] = 1001.0
        self.assertEqual(
            limiter.retry_after("account", limit=5, window_seconds=900), 0
        )

    def test_success_clears_failure_history(self):
        now = [100.0]
        limiter = WindowRateLimiter(clock=lambda: now[0])
        for _ in range(5):
            limiter.record_failure("account", limit=5, window_seconds=900)
        limiter.clear("account")
        self.assertEqual(
            limiter.retry_after("account", limit=5, window_seconds=900), 0
        )


if __name__ == "__main__":
    unittest.main()
