"""CLI entry point, input validation, and core study tracking logic."""

from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
from typing import Any

try:
    from src.storage import (
        CorruptedStorageError,
        DEFAULT_DATA_PATH,
        load_sessions,
        save_sessions,
    )
except ModuleNotFoundError:
    from storage import (
        CorruptedStorageError,
        DEFAULT_DATA_PATH,
        load_sessions,
        save_sessions,
    )

MIN_DURATION_MINUTES = 1
MAX_DURATION_MINUTES = 720


def generate_next_id(sessions: list[dict[str, Any]]) -> int:
    """Return max existing session ID + 1, or 1 when no sessions exist."""
    if not sessions:
        return 1
    return max(int(session["id"]) for session in sessions) + 1


def normalize_category(raw_category: str) -> str:
    """Strip surrounding whitespace and apply title casing to a category name."""
    cleaned = raw_category.strip()
    if not cleaned:
        raise ValueError("Category cannot be empty.")
    return cleaned.title()


def validate_subject(raw_subject: str) -> str:
    """Ensure the study subject/topic is not blank."""
    cleaned = raw_subject.strip()
    if not cleaned:
        raise ValueError("Subject cannot be empty.")
    return cleaned


def validate_duration(raw_duration: str | int) -> int:
    """Parse and validate study duration in minutes (1 to 720 inclusive)."""
    if isinstance(raw_duration, bool):
        raise ValueError("Duration must be a whole number in minutes.")

    if isinstance(raw_duration, int):
        minutes = raw_duration
    else:
        text = raw_duration.strip()
        if not text:
            raise ValueError("Duration cannot be empty.")
        try:
            minutes = int(text)
        except ValueError as exc:
            raise ValueError("Duration must be a whole number in minutes.") from exc

    if minutes < MIN_DURATION_MINUTES or minutes > MAX_DURATION_MINUTES:
        raise ValueError(
            f"Duration must be between {MIN_DURATION_MINUTES} and "
            f"{MAX_DURATION_MINUTES} minutes."
        )
    return minutes


def validate_date(raw_date: str, today: date | None = None) -> str:
    """Validate a YYYY-MM-DD date string, defaulting to today when blank."""
    cleaned = raw_date.strip()
    if not cleaned:
        reference_date = today or date.today()
        return reference_date.isoformat()

    if len(cleaned) != 10:
        raise ValueError("Date must follow the YYYY-MM-DD format (e.g., 2026-12-17).")

    try:
        parsed = datetime.strptime(cleaned, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError(
            "Invalid calendar date. Use YYYY-MM-DD (e.g., 2026-12-17)."
        ) from exc

    return parsed.isoformat()


def create_session(
    sessions: list[dict[str, Any]],
    raw_date: str,
    raw_category: str,
    raw_subject: str,
    raw_duration: str | int,
    raw_notes: str = "",
    today: date | None = None,
) -> dict[str, Any]:
    """Validate inputs and build a new study session dictionary."""
    return {
        "id": generate_next_id(sessions),
        "date": validate_date(raw_date, today=today),
        "category": normalize_category(raw_category),
        "subject": validate_subject(raw_subject),
        "duration_minutes": validate_duration(raw_duration),
        "notes": raw_notes.strip(),
    }


def calculate_summary(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate total sessions, total minutes, and minutes per category."""
    by_category: dict[str, int] = {}
    total_minutes = 0

    for session in sessions:
        minutes = int(session["duration_minutes"])
        category = normalize_category(str(session["category"]))
        total_minutes += minutes
        by_category[category] = by_category.get(category, 0) + minutes

    sorted_categories = dict(
        sorted(by_category.items(), key=lambda item: (-item[1], item[0]))
    )

    return {
        "total_sessions": len(sessions),
        "total_minutes": total_minutes,
        "by_category": sorted_categories,
    }


def format_duration_label(minutes: int) -> str:
    """Format minutes as both raw minutes and hours+minutes when >= 60."""
    if minutes < 60:
        return f"{minutes}m"
    hours, rem = divmod(minutes, 60)
    return f"{minutes}m ({hours}h {rem}m)"


def print_sessions(sessions: list[dict[str, Any]]) -> None:
    """Display all recorded study sessions in the terminal."""
    if not sessions:
        print("\nNo study sessions recorded yet. Use option 1 to add your first session.")
        return

    print("\n=== Study History ===")
    for session in sessions:
        notes_part = f" | Notes: {session['notes']}" if session.get("notes") else ""
        print(
            f"[{session['id']}] {session['date']} | "
            f"{session['category']} - {session['subject']} | "
            f"{format_duration_label(int(session['duration_minutes']))}"
            f"{notes_part}"
        )


def print_summary(sessions: list[dict[str, Any]]) -> None:
    """Display total study duration and per-category breakdown."""
    summary = calculate_summary(sessions)
    print("\n=== Study Summary ===")
    print(f"Total Sessions : {summary['total_sessions']}")
    print(f"Total Time     : {format_duration_label(summary['total_minutes'])}")

    if not summary["by_category"]:
        print("Category Split : No sessions recorded yet.")
        return

    print("Category Split :")
    for category, minutes in summary["by_category"].items():
        print(f"  - {category}: {format_duration_label(minutes)}")


def prompt_valid_input(prompt_text: str, validator: Any) -> Any:
    """Repeatedly prompt the user until validator succeeds."""
    while True:
        raw_value = input(prompt_text)
        try:
            return validator(raw_value)
        except ValueError as err:
            print(f"Invalid input: {err}")


def handle_add_session(filepath: Path) -> None:
    """Prompt user for session details, validate, and persist to JSON."""
    sessions = load_sessions(filepath)

    print("\n=== Add Study Session ===")
    session_date = prompt_valid_input(
        "Date (YYYY-MM-DD, press Enter for today): ",
        validate_date,
    )
    category = prompt_valid_input(
        "Category (e.g., UTBK, Kuliah, Mandarin): ",
        normalize_category,
    )
    subject = prompt_valid_input(
        "Subject / Topic: ",
        validate_subject,
    )
    duration = prompt_valid_input(
        "Duration in minutes (1-720): ",
        validate_duration,
    )
    notes = input("Short notes (optional): ").strip()

    new_session = {
        "id": generate_next_id(sessions),
        "date": session_date,
        "category": category,
        "subject": subject,
        "duration_minutes": duration,
        "notes": notes,
    }
    sessions.append(new_session)
    save_sessions(sessions, filepath)
    print(f"\nSaved session #{new_session['id']} ({new_session['category']} - {new_session['subject']}).")


def run_cli(filepath: Path = DEFAULT_DATA_PATH) -> None:
    """Run the interactive CLI menu loop."""
    print("Semigap Study Tracker (v1.0)")
    print(f"Data file: {filepath}")

    while True:
        print("\nChoose an action:")
        print("  1. Add study session")
        print("  2. List study history")
        print("  3. View study summary")
        print("  4. Exit")

        choice = input("Enter choice (1-4): ").strip()

        try:
            if choice == "1":
                handle_add_session(filepath)
            elif choice == "2":
                sessions = load_sessions(filepath)
                print_sessions(sessions)
            elif choice == "3":
                sessions = load_sessions(filepath)
                print_summary(sessions)
            elif choice == "4":
                print("Keep up the consistency. See you next session!")
                break
            else:
                print("Invalid choice. Please enter 1, 2, 3, or 4.")
        except CorruptedStorageError as err:
            print(f"\n[ERROR] {err}")
            print("Please inspect or fix the JSON file before running again.")
            break


def main() -> None:
    """Entry point with graceful Ctrl+C / EOF handling."""
    try:
        run_cli()
    except (KeyboardInterrupt, EOFError):
        print("\nSession closed by user. Goodbye!")


if __name__ == "__main__":
    main()
