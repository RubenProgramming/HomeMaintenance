"""Gedeelde opzet voor de tests.

kern/database.py wil een MONGO_URL; MongoClient maakt pas verbinding bij de eerste query, dus een
nep-adres is genoeg om te importeren. De functies die echt met de database werken krijgen
een mongomock-collectie (een MongoDB in het geheugen), per test een lege.
"""
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import mongomock
import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:1/test")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def dag(jaar: int, maand: int, d: int) -> datetime:
    """Een datum zoals de app hem stuurt en MongoDB hem bewaart: middernacht UTC."""
    return datetime(jaar, maand, d, tzinfo=timezone.utc)


@pytest.fixture
def db(monkeypatch):
    """Lege tax_items, contracts, jobs en businesses in het geheugen, in plaats van de echte database."""
    from modules.aangifte import regels as belasting

    client = mongomock.MongoClient(tz_aware=True)
    test_db = client["onderhoud"]
    monkeypatch.setattr(belasting, "tax_items_col", test_db["tax_items"])
    monkeypatch.setattr(belasting, "contracts_col", test_db["contracts"])
    monkeypatch.setattr(belasting, "jobs_col", test_db["jobs"])
    monkeypatch.setattr(belasting, "businesses_col", test_db["businesses"])
    return test_db
