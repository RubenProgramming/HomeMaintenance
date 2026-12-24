"""Wat je met een advies deed (verzameling insights), van één persoon.

Een module rekent een advies elke keer opnieuw uit. Hier staat alleen wat je ermee deed, met een momentopname van
de uitkomst, de gegevens en de regels van toen. Zo is later te zien waarom je iets kreeg, en of het nu anders is.
"""
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from kern.database import db
from kern.huishouden import EIGENAAR, EigenVerzameling

INSIGHTS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["module", "topic", "status", "statusAt"],
        "properties": {
            "module": {"bsonType": "string", "minLength": 1},
            "topic": {"bsonType": "string", "minLength": 1},
            "status": {"enum": ["done", "dismissed"]},
            "statusAt": {"bsonType": "date"},
            "outcome": {"bsonType": "object"},
            "inputs": {"bsonType": "object"},
            "ruleIds": {"bsonType": "array", "items": {"bsonType": "objectId"}},
            "missing": {"bsonType": "array", "items": {"bsonType": "string"}},
        },
    }
}

insights_col = EigenVerzameling(db["insights"], persoonlijk=True)


def klaarzetten() -> None:
    insights_col.ruw.create_index([(EIGENAAR, 1), ("module", 1), ("topic", 1)], unique=True)


def van(module: str) -> dict[str, dict]:
    """onderwerp -> wat je ermee deed. Staat iets er niet in, dan is het nog open."""
    return {a["topic"]: a for a in insights_col.find({"module": module})}


def zet(module: str, onderwerp: str, status: str | None, uitkomst: dict, gegevens: dict, regels: list[ObjectId], mist: list[str]) -> None:
    """status: done (geregeld), dismissed (niet nodig) of None (weer open)."""
    zoek = {"module": module, "topic": onderwerp}
    if status is None:
        insights_col.delete_one(zoek)
        return
    velden = {"status": status, "statusAt": datetime.now(timezone.utc), "outcome": uitkomst, "inputs": gegevens,
              "ruleIds": regels, "missing": mist}
    for poging in (1, 2):
        try:
            insights_col.update_one(zoek, {"$set": velden}, upsert=True)
            return
        except DuplicateKeyError:  # tegelijk door een ander verzoek toegevoegd: dan nu wijzigen
            if poging == 2:
                raise
