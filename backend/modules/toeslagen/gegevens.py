"""De verzameling van Toeslagen: per jaar wat je ontvangt."""
from pymongo.errors import DuplicateKeyError

from kern.database import db
from kern.huishouden import EIGENAAR, VELD, EigenVerzameling, als
from modules.situatie.profiel import neem_over

benefits_col = EigenVerzameling(db["benefits"], persoonlijk=True)

_BEDRAG = {"bsonType": ["int", "long", "null"], "minimum": 0}

BENEFITS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["year"],
        "properties": {
            "year": {"bsonType": ["int", "long"]},
            "received": {"bsonType": "object"},              # soort toeslag -> bedrag per maand
            # Vulde je eerst hier in; niets leest het meer, behalve _naar_mijn_situatie
            "partner": {"bsonType": ["bool", "null"]},
            "income": _BEDRAG, "partnerIncome": _BEDRAG, "assets": _BEDRAG, "partnerAssets": _BEDRAG,
            "owner": {"bsonType": ["bool", "null"]},
            "rent": _BEDRAG,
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
    _naar_mijn_situatie()


def _naar_mijn_situatie() -> None:
    """Partner en woning stonden eerst hier, per jaar. Het laatst ingevulde jaar gaat naar Mijn situatie, als daar nog
    niets staat. Je inkomen en vermogen niet: die komen uit Inkomen en Vermogen."""
    per_persoon: dict = {}
    for doc in benefits_col.ruw.find().sort("year", 1):
        velden = {
            "relation": {True: "cohabiting", False: "single"}.get(doc.get("partner")),
            "bond": True if doc.get("partner") else None,
            "partnerIncome": doc.get("partnerIncome"), "partnerAssets": doc.get("partnerAssets"),
            "home": {True: "own", False: "rent"}.get(doc.get("owner")), "rent": doc.get("rent"),
        }
        if velden := {naam: v for naam, v in velden.items() if v is not None}:
            per_persoon[doc[VELD], doc[EIGENAAR]] = velden
    for (huis, persoon), velden in per_persoon.items():
        with als(huis, persoon):
            neem_over(velden)
