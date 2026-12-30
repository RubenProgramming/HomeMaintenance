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
from bson import ObjectId
from fastapi.testclient import TestClient
from mongomock.gridfs import enable_gridfs_integration

os.environ.setdefault("MONGO_URL", "mongodb://localhost:1/test?serverSelectionTimeoutMS=100")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kern import database  # noqa: E402
from kern.bestanden import Bijlagen  # noqa: E402
from kern.huishouden import (  # noqa: E402
    EIGENAAR,
    VELD,
    EigenOpslag,
    EigenVerzameling,
    als,
)

enable_gridfs_integration()


A, B = ObjectId(), ObjectId()  # huishoudens
ANNA, BRAM, CARLA = ObjectId(), ObjectId(), ObjectId()  # Anna en Carla wonen samen in A, Bram in B


def dag(jaar: int, maand: int, d: int) -> datetime:
    """Een datum zoals de app hem stuurt en MongoDB hem bewaart: middernacht UTC."""
    return datetime(jaar, maand, d, tzinfo=timezone.utc)


def met_document(db, post_id) -> None:
    """Een document bij een post van Aangifte."""
    db["files"].insert_one({
        "owner": {"type": "tax_item", "id": post_id}, "storage": "documenten", "filename": "a.pdf",
        "uploadedAt": dag(2026, 1, 1), VELD: A, EIGENAAR: ANNA,
    })


def bestanden_in(monkeypatch, db) -> None:
    """De lijst met bestanden (kern/bestanden.py) ook in de nep-database."""
    for col in (database.eigen_bestanden_col, database.huis_bestanden_col):
        monkeypatch.setattr(col, "ruw", db["files"])


def standen_in(monkeypatch, db) -> None:
    """Standen en boekingen, met alles wat bij een rekening hoort, ook in de nep-database."""
    from kern import boekingen
    from modules.aangifte import box3
    from modules.lasten import rekeningen as contracten
    from modules.vermogen import rekeningen, standen

    monkeypatch.setattr(boekingen.transactions_col, "ruw", db["transactions"])
    monkeypatch.setattr(standen, "balances_col", db["balances"])
    monkeypatch.setattr(box3, "tax_items_col", db["tax_items"])
    monkeypatch.setattr(contracten, "contracts_col", db["contracts"])
    for module in (rekeningen, standen):
        monkeypatch.setattr(module, "accounts_col", db["accounts"])


def kern_in(monkeypatch, db) -> None:
    """Wie er in huis zijn, adviezen en de regels per jaar ook in de nep-database."""
    from kern import adviezen, jaarregels, personen
    from modules.toeslagen.bedragen import JAARREGELS

    monkeypatch.setattr(personen.people_col, "ruw", db["people"])
    monkeypatch.setattr(adviezen.insights_col, "ruw", db["insights"])
    monkeypatch.setattr(personen, "leden_col", db["users"])
    monkeypatch.setattr(jaarregels, "regels_col", db["rules"])
    jaarregels.klaarzetten(JAARREGELS)


def woont_alleen(monkeypatch) -> None:
    """Eén persoon die alleen woont: dan is alles wat er staat zichtbaar (kern/delen.py)."""
    from modules.inkomen import route as inkomen
    from modules.inkomen import zzp
    from modules.lasten import rekeningen
    from modules.lasten import route as lasten
    from modules.lijstjes import regels as lijstjes
    from modules.vermogen import regels, route

    alleen = {
        "zichtbaar": lambda haal: haal(),
        "van_iedereen": lambda haal: [(None, haal())],
        "tel_zichtbaar": lambda col, zoek: col.count_documents(zoek),
        "los_in_huis": lambda col, zoek, wijziging: col.update_many(zoek, wijziging),
    }
    for module in (inkomen, zzp, lasten, rekeningen, lijstjes, regels, route):
        for naam, functie in alleen.items():
            if hasattr(module, naam):
                monkeypatch.setattr(module, naam, functie)


@pytest.fixture
def db(monkeypatch):
    """Lege tax_items, contracts, jobs en businesses in het geheugen, in plaats van de echte database."""
    from modules.aangifte import bronnen, gegevens, melding
    from modules.aangifte import regels as belasting
    from modules.inkomen import aangifte as inkomen
    from modules.lasten import aangifte as lasten

    client = mongomock.MongoClient(tz_aware=True)
    test_db = client["onderhoud"]
    monkeypatch.setattr(belasting, "tax_items_col", test_db["tax_items"])
    for module in (gegevens, bronnen, melding):
        monkeypatch.setattr(module, "tax_items_col", test_db["tax_items"])
    monkeypatch.setattr(lasten, "contracts_col", test_db["contracts"])
    monkeypatch.setattr(inkomen, "jobs_col", test_db["jobs"])
    monkeypatch.setattr(inkomen, "businesses_col", test_db["businesses"])
    woont_alleen(monkeypatch)
    bestanden_in(monkeypatch, test_db)
    standen_in(monkeypatch, test_db)
    with als(A, ANNA):
        yield test_db


# ---------- De hele app (test_huishouden.py en test_samen.py) ----------



def opslag_in(db, naam: str, persoonlijk: bool = False) -> EigenOpslag:
    opslag = EigenOpslag(db, naam, persoonlijk)
    opslag._ruw._timeout = None  # pymongo leest dit van de database, en mongomock maakt er een verzameling van
    return opslag


@pytest.fixture
def app(monkeypatch):
    """De echte app op een database in het geheugen, met Anna en Carla in huishouden A en Bram in B."""
    import main
    from kern import wie

    RUW = {naam: ding.name for naam, ding in vars(database).items() if naam.endswith("_col")}
    db = mongomock.MongoClient(tz_aware=True)["onderhoud"]
    monkeypatch.setattr(mongomock.collection.Cursor, "collation", lambda cursor, _: cursor, raising=False)
    for module in list(sys.modules.values()):
        for ding in list(vars(module).values()) if getattr(module, "__name__", "").startswith(("kern", "modules")) else []:
            ding = ding.opslag if isinstance(ding, Bijlagen) else ding
            if isinstance(ding, EigenVerzameling):
                monkeypatch.setattr(ding, "ruw", db[ding.name])
            elif isinstance(ding, EigenOpslag):
                nieuw = opslag_in(db, ding.naam, ding.persoonlijk)
                monkeypatch.setattr(ding, "files", nieuw.files)
                monkeypatch.setattr(ding, "_ruw", nieuw._ruw)
        if hasattr(module, "NAAM_COLLATIE"):
            monkeypatch.setattr(module, "NAAM_COLLATIE", None)  # mongomock kan niet sorteren met een collatie
        for naam in ("instellingen_col", "huishoudens_col", "leden_col", "uitnodigingen_col", "omzettingen_col", "regels_col", "db"):
            if getattr(module, "__name__", "").startswith(("kern", "modules")) and hasattr(module, naam):
                monkeypatch.setattr(module, naam, db if naam == "db" else db[RUW[naam]])
    kern_in(monkeypatch, db)
    db["households"].insert_many([{"_id": A, "name": "A"}, {"_id": B, "name": "B"}])
    db["users"].insert_many([
        {"_id": wie_, "email": f"{naam.lower()}@example.com", "name": naam, VELD: huis, "createdAt": datetime(2026, 1, i, tzinfo=timezone.utc)}
        for i, (wie_, naam, huis) in enumerate(((ANNA, "Anna", A), (BRAM, "Bram", B), (CARLA, "Carla", A)), 1)
    ])
    ingelogd = {}
    monkeypatch.setattr(wie, "bepaal", lambda token: db["users"].find_one({"_id": ingelogd["wie"]}))
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    client = TestClient(main.app, raise_server_exceptions=True)  # zonder "with": niet starten, geen echte database

    def wordt(persoon):
        ingelogd["wie"] = persoon
        return client

    return wordt, db, main.app


