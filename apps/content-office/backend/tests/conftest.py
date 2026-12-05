"""Test-wide isolation.

- Never read or write the operator's real YouTube token file.
- Never read the operator's private lists (benchmark creators, followed blogs). Tests get a
  synthetic list instead.
- Price expiry is a production stop that the operator lifts after re-checking prices. Tests use
  a validity window relative to today, so a calendar date passing does not turn unrelated tests
  red. Tests about expiry still set a past date themselves.
"""
import importlib
import json
from datetime import datetime, timedelta, timezone

import pytest

SAMPLE_BENCHMARK_SOURCES = {"sources": [
    {"id": "sample-instagram", "creator_id": "sample-a", "name": "creator.sample", "platform": "instagram",
     "url": "https://www.instagram.com/creator.sample/", "fields": ["AI 활용", "업무 자동화", "콘텐츠 제작"]},
    {"id": "sample-youtube", "creator_id": "sample-b", "name": "예시 채널", "platform": "youtube",
     "url": "https://www.youtube.com/@sample_channel", "fields": ["AI 활용", "업무 자동화", "콘텐츠 제작"],
     "channel_id": "UCsampleChannelId00000AA"},
]}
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
def private_config_dir(tmp_path_factory, monkeypatch):
    folder = tmp_path_factory.mktemp("private-config")
    (folder / "benchmark-sources.json").write_text(json.dumps(SAMPLE_BENCHMARK_SOURCES, ensure_ascii=False),
                                                   encoding="utf-8")
    monkeypatch.setenv("OFFICE_PRIVATE_CONFIG_DIR", str(folder))
    return folder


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
