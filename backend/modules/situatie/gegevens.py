"""De verzameling van Mijn situatie: per persoon één, met alleen wat die zelf invulde."""
from kern.database import db
from kern.huishouden import EIGENAAR, EigenVerzameling

situations_col = EigenVerzameling(db["situations"], persoonlijk=True)

_BEDRAG = {"bsonType": ["int", "long", "null"], "minimum": 0}

SITUATIONS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["ownerId"],
        "properties": {
            "relation": {"enum": ["single", "cohabiting", "married", None]},
            "bond": {"bsonType": ["bool", "null"]},  # alleen bij samenwonen, zie regels.py
            "partnerIncome": _BEDRAG, "partnerAssets": _BEDRAG,
            "home": {"enum": ["own", "rent", None]},  # leeg = uit Vermogen of Vaste lasten
            "rent": _BEDRAG,
        },
    }
}
SCHEMAS = {"situations": SITUATIONS_SCHEMA}


def klaarzetten() -> None:
    situations_col.ruw.create_index(EIGENAAR, unique=True)
