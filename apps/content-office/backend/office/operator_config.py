"""Operator-only lists that stay out of the public repository.

The public code ships neutral defaults. The real lists (which blogs the news board follows,
which creators the benchmark board watches, which originals were confirmed in a browser) live
on the server next to the other runtime state:

    OFFICE_PRIVATE_CONFIG_DIR            (explicit), or
    <OFFICE_STATE_DIR>/private-config    (default)

A missing, unreadable or wrongly shaped file falls back to the public default. Nothing here is
fetched from the network and nothing is written back.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

NEWS_SOURCES = "news-sources.json"
BENCHMARK_SOURCES = "benchmark-sources.json"
OBSERVATION_ORIGINALS = "observation-originals.json"
MAX_BYTES = 256 * 1024


def state_dir() -> Path:
    return Path(os.environ.get("OFFICE_STATE_DIR") or Path.home() / ".local/state/heobrain-content-office")


def config_dir() -> Path:
    explicit = os.environ.get("OFFICE_PRIVATE_CONFIG_DIR")
    return Path(explicit) if explicit else state_dir() / "private-config"


def load(name: str, default):
    """Return the parsed JSON file `name`, or `default` when it is absent or not the same type."""
    path = config_dir() / name
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_BYTES:
            return default
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default
    return value if isinstance(value, type(default)) else default
