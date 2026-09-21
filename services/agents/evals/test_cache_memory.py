"""The optional result cache must stay bounded in a long-running worker."""

import unittest
from unittest.mock import AsyncMock, patch

from app import cache


class CacheMemoryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.original_limit = cache._MAX_MEMORY_ENTRIES
        cache._MAX_MEMORY_ENTRIES = 3
        cache._memory.clear()
        self.redis_patch = patch.object(cache, "_redis_set", new_callable=AsyncMock)
        self.redis_patch.start()

    async def asyncTearDown(self):
        self.redis_patch.stop()
        cache._memory.clear()
        cache._MAX_MEMORY_ENTRIES = self.original_limit

    async def test_evicts_least_recently_used_live_entry(self):
        for key in ("a", "b", "c"):
            await cache.put(key, key, 60)
        self.assertEqual(cache.peek("a"), "a")
        await cache.put("d", "d", 60)
        self.assertEqual(list(cache._memory), ["c", "a", "d"])
        self.assertIsNone(cache.peek("b"))

    async def test_expired_entries_do_not_consume_capacity(self):
        await cache.put("expired", 1, -1)
        for key in ("a", "b", "c"):
            await cache.put(key, key, 60)
        self.assertEqual(list(cache._memory), ["a", "b", "c"])
