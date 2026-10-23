"""Loads config/settings.yaml and resolves repo-relative paths."""
import os
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = Path(os.getenv("CASELEDGER_CONFIG", ROOT / "config" / "engine" / "settings.yaml"))


@lru_cache
def settings() -> dict:
    with open(CONFIG_PATH) as f:
        return yaml.safe_load(f)


def path(key: str) -> Path:
    """Absolute path for an entry under `paths:` (or any repo-relative string)."""
    value = settings()["paths"].get(key, key)
    p = Path(value)
    return p if p.is_absolute() else ROOT / p


def repo_path(value: str) -> Path:
    p = Path(value)
    return p if p.is_absolute() else ROOT / p
