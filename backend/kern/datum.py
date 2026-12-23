"""Datums rekenen we als kalenderdag in Nederlandse tijd. De app stuurt een datum als
"2027-01-01T00:00:00Z" (middernacht UTC); in Amsterdam is dat 01:00 op dezelfde dag.
"""
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from dateutil.relativedelta import relativedelta

TIJDZONE = ZoneInfo("Europe/Amsterdam")


def vandaag() -> date:
    return datetime.now(TIJDZONE).date()


def als_dag(waarde) -> date | None:
    """datetime uit MongoDB of de app → kalenderdag in Nederland."""
    if waarde is None:
        return None
    if isinstance(waarde, datetime):
        if waarde.tzinfo is None:
            waarde = waarde.replace(tzinfo=timezone.utc)
        return waarde.astimezone(TIJDZONE).date()
    return waarde


def als_datetime(dag: date | None) -> datetime | None:
    """Kalenderdag → middernacht UTC, dezelfde vorm als de app stuurt."""
    return datetime.combine(dag, time(), tzinfo=timezone.utc) if dag else None


def bereken_volgende(datum, every, unit):
    if unit in ("days", "weeks", "months", "years"):
        return datum + relativedelta(**{unit: every})
    else:
        raise ValueError(f"Onbekende unit: {unit}")
