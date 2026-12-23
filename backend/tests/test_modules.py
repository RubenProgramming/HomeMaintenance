"""De afspraken voor modules (docs/modules.md), en wat de AI-agent straks kan opvragen."""
import inspect
import json
import re
from datetime import date
from pathlib import Path

import mongomock
import pytest
from bson import ObjectId
from conftest import ANNA, A, bestanden_in, dag, woont_alleen

from kern.huishouden import als
from modules import MODULES

MAP = Path(__file__).parent.parent / "modules"

# Modules die nog in de verzameling van een ander kijken: (wie, van wie). Dit wordt minder als
# Aangifte en Standen verbouwd zijn (stap 5 en 6). Er komt niets bij: vraag het aan de andere module.
NOG_TOEGESTAAN = {
    ("vermogen", "aangifte"), ("vermogen", "lasten"),
    ("inkomen", "aangifte"),
    ("aangifte", "lasten"), ("aangifte", "inkomen"),
    ("lasten", "vermogen"),
}


def test_elke_map_is_aangemeld():
    assert sorted(m.naam for m in MODULES) == sorted(p.parent.name for p in MAP.glob("*/module.py"))


def test_elke_verzameling_hoort_bij_een_module():
    alle = [naam for m in MODULES for naam in m.schemas]
    assert len(alle) == len(set(alle))


def test_modules_blijven_uit_elkaars_verzamelingen():
    gevonden = set()
    for bestand in MAP.glob("*/*.py"):
        for ander in re.findall(r"^\s*from modules\.(\w+)\.gegevens import", bestand.read_text(), re.M):
            if ander != bestand.parent.name:
                gevonden.add((bestand.parent.name, ander))
    assert gevonden == NOG_TOEGESTAAN


def test_kern_kent_geen_losse_modules():
    for bestand in (MAP.parent / "kern").glob("*.py"):
        assert not re.search(r"^\s*(from|import) modules\.", bestand.read_text(), re.M), bestand.name


# ---------- Leesfuncties ----------

FUNCTIES = {f.naam: f for m in MODULES for f in m.leesfuncties}


@pytest.fixture
def vol(monkeypatch):
    """Een kleine database, overal waar een module een verzameling gebruikt."""
    import sys

    db = mongomock.MongoClient(tz_aware=True)["onderhoud"]
    for naam, module in list(sys.modules.items()):
        if naam.startswith("modules."):
            for col, inhoud in list(vars(module).items()):
                if col.endswith("_col"):
                    monkeypatch.setattr(module, col, db[inhoud.name])
            if hasattr(module, "vandaag"):
                monkeypatch.setattr(module, "vandaag", lambda: date(2026, 12, 21))
            if hasattr(module, "NAAM_COLLATIE"):
                monkeypatch.setattr(module, "NAAM_COLLATIE", None)
    woont_alleen(monkeypatch)
    bestanden_in(monkeypatch, db)
    zolder, *cats = db["labels"].insert_many([{"name": n} for n in ("Zolder", "Verzekeringen", "Abonnementen", "Wonen")]).inserted_ids
    apparaat, taak = ObjectId(), ObjectId()
    db["assets"].insert_one({"_id": apparaat, "name": "CV-ketel", "roomIds": [zolder], "archivedAt": None})
    db["tasks"].insert_one({"_id": taak, "assetId": apparaat, "title": "Beurt", "every": 1, "unit": "years", "nextDue": dag(2027, 3, 1), "archivedAt": None})
    db["logs"].insert_many([
        {"assetId": apparaat, "taskId": taak, "doneAt": dag(2026, 3, 1), "cost": 12050},
        {"assetId": apparaat, "title": "Pomp", "doneAt": dag(2025, 3, 1), "cost": 5000},
    ])
    prijs = [{"amount": 12000, "per": "year", "since": dag(2020, 1, 1)}]
    db["contracts"].insert_many([
        {"name": "Inboedel", "kind": "insurance", "categoryId": cats[0], "prices": prijs, "renewal": "monthly", "archivedAt": None},
        {"name": "Krant", "kind": "subscription", "categoryId": cats[1], "prices": prijs, "renewal": "monthly", "archivedAt": None},
        {"name": "Oud", "kind": "contract", "categoryId": cats[2], "prices": prijs, "renewal": "monthly", "archivedAt": dag(2025, 1, 1)},
    ])
    db["accounts"].insert_one({"name": "Huis", "type": "home", "order": 0, "balances": [{"date": dag(2026, 5, 1), "amount": 30000000}]})
    db["jobs"].insert_one({"employer": "Bedrijf", "bonuses": [], "terms": [
        {"id": "a", "since": dag(2026, 1, 1), "salary": 400000, "per": "month", "holidayPct": 8, "holidayMonth": 5, "yearEndPct": 0, "pension": 0},
    ]})
    with als(A, ANNA):
        yield db


def test_elke_leesfunctie_is_te_kiezen_en_zonder_argumenten_te_gebruiken(vol):
    assert len(FUNCTIES) == sum(len(m.leesfuncties) for m in MODULES)  # geen dubbele namen
    for functie in FUNCTIES.values():
        assert len(functie.uitleg) > 40
        assert all(p.default is not p.empty for p in inspect.signature(functie.functie).parameters.values())
        json.dumps(functie.functie())  # alleen gewone waarden, geen id's of datums van MongoDB


def test_vaste_lasten_in_euros_en_per_categorie(vol):
    vraag = FUNCTIES["vaste_lasten"].functie
    assert vraag()["per_maand"] == 20.0
    alleen = vraag("verzekeringen")
    assert (alleen["per_maand"], [c["naam"] for c in alleen["contracten"]]) == (10.0, ["Inboedel"])


def test_logboek_per_jaar(vol):
    regels = FUNCTIES["logboek"].functie(2026)
    assert regels["totale_kosten"] == 120.5
    assert [(r["wat"], r["datum"]) for r in regels["regels"]] == [("Beurt", "2026-03-01")]


def test_vermogen_en_inkomen(vol):
    assert FUNCTIES["vermogen"].functie()["nu"]["vermogen"] == 300000.0
    assert FUNCTIES["inkomen"].functie()["loon_dit_jaar"]["bruto"] == 49280.0  # vakantiegeld in mei, over januari tot en met april


def test_aangifte_zonder_jaar_is_vorig_jaar(vol):
    uit = FUNCTIES["aangifte"].functie()
    assert (uit["belastingjaar"], uit["posten"]) == (2025, [])
    assert FUNCTIES["aangifte"].functie(2026)["posten"][0]["van"] == "Bedrijf"
