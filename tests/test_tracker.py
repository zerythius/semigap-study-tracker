"""Unit tests for study tracker validation, logic, and safe JSON storage."""

from __future__ import annotations

from datetime import date
from pathlib import Path
import pytest

from src.main import (
    calculate_summary,
    create_session,
    generate_next_id,
    normalize_category,
    validate_date,
    validate_duration,
)
from src.storage import CorruptedStorageError, load_sessions, save_sessions


def test_generate_next_id_empty_and_after_deletion() -> None:
    assert generate_next_id([]) == 1
    # Simulates ID 2 having been deleted while ID 1 and ID 3 remain
    sessions = [{"id": 1}, {"id": 3}]
    assert generate_next_id(sessions) == 4


def test_normalize_category_strips_and_title_cases() -> None:
    assert normalize_category("  utbk  ") == "Utbk"
    assert normalize_category("UTBK") == "Utbk"
    assert normalize_category("kuliah ti") == "Kuliah Ti"

    with pytest.raises(ValueError):
        normalize_category("   ")


def test_validate_duration_bounds_and_types() -> None:
    assert validate_duration("45") == 45
    assert validate_duration(1) == 1
    assert validate_duration(720) == 720

    for invalid in ("0", "-10", "721", "abc", "", True):
        with pytest.raises(ValueError):
            validate_duration(invalid)


def test_validate_date_format_calendar_and_default_today() -> None:
    fixed_today = date(2026, 12, 17)
    assert validate_date("", today=fixed_today) == "2026-12-17"
    assert validate_date("2026-12-01", today=fixed_today) == "2026-12-01"

    for invalid in ("2026-02-30", "2026-12-1", "17-12-2026", "not-a-date"):
        with pytest.raises(ValueError):
            validate_date(invalid, today=fixed_today)


def test_create_session_and_summary_aggregation() -> None:
    sessions: list[dict] = []
    s1 = create_session(
        sessions,
        raw_date="2026-12-17",
        raw_category="  utbk ",
        raw_subject="Penalaran Matematika",
        raw_duration="90",
        raw_notes="Latihan 20 soal",
    )
    sessions.append(s1)

    s2 = create_session(
        sessions,
        raw_date="2026-12-17",
        raw_category="UTBK",
        raw_subject="Literasi Bahasa",
        raw_duration=60,
    )
    sessions.append(s2)

    s3 = create_session(
        sessions,
        raw_date="2026-12-17",
        raw_category="kuliah",
        raw_subject="Dasar Pemrograman",
        raw_duration=45,
    )
    sessions.append(s3)

    summary = calculate_summary(sessions)
    assert summary["total_sessions"] == 3
    assert summary["total_minutes"] == 195
    assert summary["by_category"] == {"Utbk": 150, "Kuliah": 45}


def test_storage_creates_new_file_when_missing(tmp_path: Path) -> None:
    target = tmp_path / "nested" / "data.json"
    sessions = load_sessions(target)

    assert sessions == []
    assert target.exists()
    assert target.read_text(encoding="utf-8").strip() == "[]"


def test_storage_roundtrip(tmp_path: Path) -> None:
    target = tmp_path / "data.json"
    sample = [
        {
            "id": 1,
            "date": "2026-12-17",
            "category": "Utbk",
            "subject": "Penalaran Umum",
            "duration_minutes": 60,
            "notes": "",
        }
    ]
    save_sessions(sample, target)
    loaded = load_sessions(target)
    assert loaded == sample


def test_storage_backs_up_corrupted_json_without_overwriting(tmp_path: Path) -> None:
    target = tmp_path / "data.json"
    corrupted_content = '[{"id": 1, "subject": "Kalkulus"'  # missing closing bracket
    target.write_text(corrupted_content, encoding="utf-8")

    with pytest.raises(CorruptedStorageError) as exc_info:
        load_sessions(target)

    backup = Path(f"{target}.bak")
    assert exc_info.value.backup_path == backup
    assert backup.exists()
    assert backup.read_text(encoding="utf-8") == corrupted_content
    # Original corrupted file must not be silently overwritten with []
    assert target.read_text(encoding="utf-8") == corrupted_content
