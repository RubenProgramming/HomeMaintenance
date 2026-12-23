"""De verzamelingen van Inkomen."""
from kern.database import db
from kern.huishouden import EigenVerzameling

jobs_col = EigenVerzameling(db["jobs"], persoonlijk=True)              # loondienst: contracten per ingangsdatum en bonussen
businesses_col = EigenVerzameling(db["businesses"], persoonlijk=True)  # eigen onderneming (ZZP): ontvangsten en kosten op datum

JOBS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["employer", "terms"],
        "properties": {
            "employer": {"bsonType": "string", "minLength": 1},
            "startDate": {"bsonType": ["date", "null"]},
            "notes": {"bsonType": ["string", "null"]},
            "terms": {
                "bsonType": "array",
                "minItems": 1,
                "items": {
                    "bsonType": "object",
                    "required": ["id", "since", "salary", "per"],
                    "properties": {
                        "since": {"bsonType": "date"},
                        "until": {"bsonType": ["date", "null"]},
                        "salary": {"bsonType": ["int", "long"], "minimum": 0},
                        "per": {"enum": ["month", "4weeks"]},
                        "document": {"bsonType": ["object", "null"]},
                    },
                },
            },
            "bonuses": {"bsonType": "array"},
        },
    }
}

BUSINESSES_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["name", "entries"],
        "properties": {
            "name": {"bsonType": "string", "minLength": 1},
            "form": {"enum": ["enterprise", "other"]},
            "kvk": {"bsonType": ["string", "null"]},
            "kor": {"bsonType": "bool"},
            "notes": {"bsonType": ["string", "null"]},
            "entries": {
                "bsonType": "array",
                "items": {
                    "bsonType": "object",
                    "required": ["id", "kind", "date", "amount"],
                    "properties": {
                        "kind": {"enum": ["revenue", "cost"]},
                        "date": {"bsonType": "date"},
                        "amount": {"bsonType": ["int", "long"], "minimum": 1},
                    },
                },
            },
        },
    }
}

SCHEMAS = {"jobs": JOBS_SCHEMA, "businesses": BUSINESSES_SCHEMA}


def klaarzetten() -> None:
    """Geen indexen: het zijn er maar een paar."""
