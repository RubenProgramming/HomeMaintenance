"""Welke meldingen er al geweest zijn (verzameling notifications), zodat dezelfde maar één keer komt.

Een sleutel zegt waar het over gaat, zoals "contract:<id>:opzeg:2027-01-01". Voor ieder apart.
"""
from collections.abc import Iterable
from datetime import datetime, timezone

from pymongo.errors import DuplicateKeyError

from kern.database import db
from kern.huishouden import EIGENAAR, EigenVerzameling

NOTIFICATIONS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["key", "sentAt"],
        "properties": {"key": {"bsonType": "string", "minLength": 1}, "sentAt": {"bsonType": "date"}},
    }
}

verstuurd_col = EigenVerzameling(db["notifications"], persoonlijk=True)


def klaarzetten() -> None:
    verstuurd_col.ruw.create_index([(EIGENAAR, 1), ("key", 1)], unique=True)


def al_verstuurd() -> set[str]:
    return set(verstuurd_col.distinct("key"))


def onthoud(sleutels: Iterable[str]) -> None:
    """Mag vaker met dezelfde sleutel."""
    for sleutel in sleutels:
        try:
            verstuurd_col.update_one({"key": sleutel}, {"$setOnInsert": {"sentAt": datetime.now(timezone.utc)}}, upsert=True)
        except DuplicateKeyError:
            pass  # tegelijk onthouden


def vergeet(begin: str) -> None:
    """Alles over iets wat weg is, bijvoorbeeld "contract:<id>:"."""
    verstuurd_col.delete_many({"key": {"$gte": begin, "$lt": begin + "\uffff"}})
