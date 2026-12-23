"""De verzameling van Toeslagen: per jaar wat je zelf invulde en wat je ontvangt."""
from pymongo.errors import DuplicateKeyError

from kern.database import db
from kern.huishouden import EIGENAAR, EigenVerzameling

benefits_col = EigenVerzameling(db["benefits"], persoonlijk=True)

_BEDRAG = {"bsonType": ["int", "long", "null"], "minimum": 0}

BENEFITS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["year"],
        "properties": {
            "year": {"bsonType": ["int", "long"]},
            "partner": {"bsonType": ["bool", "null"]},      # had je dat jaar een toeslagpartner
            # Leeg = uit de andere modules (situatie.py)
            "income": _BEDRAG, "partnerIncome": _BEDRAG, "assets": _BEDRAG, "partnerAssets": _BEDRAG,
            "owner": {"bsonType": ["bool", "null"]},
            "rent": _BEDRAG,
            "received": {"bsonType": "object"},              # soort toeslag -> bedrag per maand
        },
    }
}

SCHEMAS = {"benefits": BENEFITS_SCHEMA}


def zet(jaar: int, velden: dict) -> None:
    for poging in (1, 2):
        try:
            benefits_col.update_one({"year": jaar}, {"$set": velden}, upsert=True)
            return
        except DuplicateKeyError:  # tegelijk door een ander verzoek toegevoegd: dan nu wijzigen
            if poging == 2:
                raise


def klaarzetten() -> None:
    benefits_col.ruw.create_index([(EIGENAAR, 1), ("year", 1)], unique=True)
