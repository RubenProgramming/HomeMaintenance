"""Bedragen en grenzen van de overheid, per jaar (verzameling rules), met de bron erbij.

Ze gelden voor iedereen en horen dus niet bij een huishouden. Een module geeft ze op in module.py (`regels`);
bij het starten komen ze in de database. Wijzigen doe je in de code: dan is na te lezen wat er wanneer veranderde.
"""
from dataclasses import dataclass
from datetime import date

from kern.database import regels_col
from kern.datum import als_datetime

RULES_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["topic", "validFrom", "validTo", "values", "sourceUrls", "checkedAt"],
        "properties": {
            "topic": {"bsonType": "string", "minLength": 1},
            "validFrom": {"bsonType": "date"},
            "validTo": {"bsonType": "date"},
            "values": {"bsonType": "object"},
            "sourceUrls": {"bsonType": "array", "items": {"bsonType": "string"}},
            "checkedAt": {"bsonType": "date"},
        },
    }
}


@dataclass(frozen=True)
class Jaarregel:
    onderwerp: str                 # zoals "zorgtoeslag"
    jaar: int
    waarden: dict                  # bedragen in centen, percentages als getal (13.76)
    bronnen: tuple[str, ...]       # waar het staat
    nagekeken: date


def klaarzetten(regels: list[Jaarregel]) -> None:
    regels_col.create_index([("topic", 1), ("validFrom", 1)], unique=True)
    for r in regels:
        regels_col.update_one(
            {"topic": r.onderwerp, "validFrom": als_datetime(date(r.jaar, 1, 1))},
            {"$set": {"validTo": als_datetime(date(r.jaar, 12, 31)), "values": r.waarden,
                      "sourceUrls": list(r.bronnen), "checkedAt": als_datetime(r.nagekeken)}},
            upsert=True,
        )


def van_jaar(jaar: int, onderwerpen: tuple[str, ...]) -> dict[str, dict]:
    """onderwerp -> de regel van dat jaar. Wat er niet is ontbreekt: dan weten we de bedragen (nog) niet."""
    begin = als_datetime(date(jaar, 1, 1))
    return {r["topic"]: r for r in regels_col.find({"topic": {"$in": list(onderwerpen)}, "validFrom": begin})}


def jaren(onderwerpen: tuple[str, ...]) -> list[int]:
    """Van welke jaren we iets weten, nieuwste eerst."""
    return sorted({r["validFrom"].year for r in regels_col.find({"topic": {"$in": list(onderwerpen)}}, {"validFrom": 1})}, reverse=True)
