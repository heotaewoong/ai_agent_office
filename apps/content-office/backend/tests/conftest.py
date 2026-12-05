"""Test-wide isolation.

- Never read or write the operator's real YouTube token file.
- Price expiry is a production stop that the operator lifts after re-checking prices. Tests use
  a validity window relative to today, so a calendar date passing does not turn unrelated tests
  red. Tests about expiry still set a past date themselves.
"""
import importlib
from datetime import datetime, timedelta, timezone

import pytest

PRICE_DATES = (
    ("office.providers", "DEFAULT_PRICE_VALID_UNTIL"),
    ("office.research_query", "DEFAULT_PRICE_VALID_UNTIL"),
    ("office.image_provider", "PRICE_VALID_UNTIL"),
    ("office.video_provider", "PRICE_VALID_UNTIL"),
    ("office.openai_speech", "PRICE_VALID_UNTIL"),
    ("office.speech_provider", "PRICE_VALID_UNTIL"),
)


@pytest.fixture(autouse=True)
def isolated_secrets_file(tmp_path_factory, monkeypatch):
    path = tmp_path_factory.mktemp("office-secrets") / "youtube-tokens.json"
    monkeypatch.setenv("OFFICE_SECRETS_FILE", str(path))
    return path


@pytest.fixture(autouse=True)
def current_price_validity(monkeypatch):
    future = (datetime.now(timezone.utc) + timedelta(days=365)).replace(microsecond=0).isoformat()
    for module_name, attribute in PRICE_DATES:
        module = importlib.import_module(module_name)
        if hasattr(module, attribute):
            monkeypatch.setattr(module, attribute, future)
        pricing = getattr(module, "PRICING", None)
        if isinstance(pricing, dict) and "valid_until" in pricing:
            monkeypatch.setitem(pricing, "valid_until", future)
    return future
