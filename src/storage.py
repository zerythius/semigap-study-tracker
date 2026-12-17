"""Safe JSON storage layer for study session records."""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

DEFAULT_DATA_PATH = Path("data") / "data.json"


class CorruptedStorageError(Exception):
    """Raised when the JSON storage file cannot be parsed or has invalid structure."""

    def __init__(self, message: str, backup_path: Path) -> None:
        super().__init__(message)
        self.backup_path = backup_path


def _backup_corrupted_file(filepath: Path) -> Path:
    """Copy a corrupted JSON file to a .bak file so existing data is preserved."""
    backup_path = Path(f"{filepath}.bak")
    shutil.copy2(filepath, backup_path)
    return backup_path


def load_sessions(filepath: Path | str = DEFAULT_DATA_PATH) -> list[dict[str, Any]]:
    """Load study sessions from a JSON file safely.

    If the file does not exist yet, creates parent directories and initializes
    the file with an empty JSON list ([]).
    If the file exists but contains invalid JSON or a non-list root value,
    backs it up to `<filename>.bak` and raises CorruptedStorageError instead
    of silently overwriting old data.
    """
    path = Path(filepath)

    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        save_sessions([], path)
        return []

    try:
        raw_text = path.read_text(encoding="utf-8")
        data = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        backup_path = _backup_corrupted_file(path)
        raise CorruptedStorageError(
            f"Storage file '{path}' contains invalid JSON. "
            f"A backup was saved to '{backup_path}'.",
            backup_path=backup_path,
        ) from exc

    if not isinstance(data, list):
        backup_path = _backup_corrupted_file(path)
        raise CorruptedStorageError(
            f"Storage file '{path}' must contain a JSON list at the top level. "
            f"A backup was saved to '{backup_path}'.",
            backup_path=backup_path,
        )

    return data


def save_sessions(
    sessions: list[dict[str, Any]],
    filepath: Path | str = DEFAULT_DATA_PATH,
) -> None:
    """Persist study sessions to disk as formatted UTF-8 JSON."""
    path = Path(filepath)
    path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(sessions, indent=2, ensure_ascii=False)
    path.write_text(serialized + "\n", encoding="utf-8")
