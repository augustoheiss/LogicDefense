"""
Deterministic unit tests for PlaywrightPDFService idle reaper, concurrency limit,
and FastAPI lifespan/CORS helpers in backend/main.py (no Chromium launch required).
"""

import asyncio
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.cv_pdf_service import PlaywrightPDFService  # noqa: E402
import main as gateway_main  # noqa: E402


class TestPlaywrightIdleReaperAndGateway(unittest.TestCase):
    def test_cors_origins_parser(self):
        prev = os.environ.get("CORS_ALLOWED_ORIGINS")
        try:
            os.environ.pop("CORS_ALLOWED_ORIGINS", None)
            self.assertEqual(gateway_main._parse_cors_origins(), ["*"])

            os.environ["CORS_ALLOWED_ORIGINS"] = "https://heisslab.com.br/, https://api.heisslab.com.br "
            self.assertEqual(
                gateway_main._parse_cors_origins(),
                ["https://heisslab.com.br", "https://api.heisslab.com.br"],
            )
        finally:
            if prev is None:
                os.environ.pop("CORS_ALLOWED_ORIGINS", None)
            else:
                os.environ["CORS_ALLOWED_ORIGINS"] = prev

    def test_idle_reaper_closes_browser_after_ttl(self):
        prev_ttl = os.environ.get("PLAYWRIGHT_IDLE_TTL_SECONDS")
        prev_conc = os.environ.get("MAX_CONCURRENT_PDF")
        try:
            os.environ["PLAYWRIGHT_IDLE_TTL_SECONDS"] = "0.08"
            os.environ["MAX_CONCURRENT_PDF"] = "1"

            async def _run():
                PlaywrightPDFService._ensure_loop_primitives()
                self.assertEqual(PlaywrightPDFService._get_max_concurrent(), 1)

                fake_browser = AsyncMock()
                fake_pw = AsyncMock()
                PlaywrightPDFService._browser = fake_browser
                PlaywrightPDFService._playwright = fake_pw
                PlaywrightPDFService._active_renders = 0

                PlaywrightPDFService._touch_and_schedule_reaper()
                await asyncio.sleep(0.25)

                fake_browser.close.assert_awaited_once()
                fake_pw.stop.assert_awaited_once()
                self.assertIsNone(PlaywrightPDFService._browser)
                self.assertIsNone(PlaywrightPDFService._playwright)

            asyncio.run(_run())
        finally:
            if prev_ttl is None:
                os.environ.pop("PLAYWRIGHT_IDLE_TTL_SECONDS", None)
            else:
                os.environ["PLAYWRIGHT_IDLE_TTL_SECONDS"] = prev_ttl
            if prev_conc is None:
                os.environ.pop("MAX_CONCURRENT_PDF", None)
            else:
                os.environ["MAX_CONCURRENT_PDF"] = prev_conc

    def test_idle_reaper_respects_active_renders(self):
        prev_ttl = os.environ.get("PLAYWRIGHT_IDLE_TTL_SECONDS")
        try:
            os.environ["PLAYWRIGHT_IDLE_TTL_SECONDS"] = "0.05"

            async def _run():
                PlaywrightPDFService._ensure_loop_primitives()
                fake_browser = AsyncMock()
                fake_pw = AsyncMock()
                PlaywrightPDFService._browser = fake_browser
                PlaywrightPDFService._playwright = fake_pw
                PlaywrightPDFService._active_renders = 1

                PlaywrightPDFService._touch_and_schedule_reaper()
                await asyncio.sleep(0.15)
                fake_browser.close.assert_not_awaited()

                # Release active render and let reaper clean up
                PlaywrightPDFService._active_renders = 0
                await asyncio.sleep(0.15)
                fake_browser.close.assert_awaited_once()

            asyncio.run(_run())
        finally:
            if prev_ttl is None:
                os.environ.pop("PLAYWRIGHT_IDLE_TTL_SECONDS", None)
            else:
                os.environ["PLAYWRIGHT_IDLE_TTL_SECONDS"] = prev_ttl


if __name__ == "__main__":
    unittest.main()
