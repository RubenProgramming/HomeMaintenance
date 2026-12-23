"""De verzamelingen van Vaste lasten: contracten, verzekeringen en abonnementen."""
from kern.database import db
from kern.huishouden import EigenVerzameling
from kern.labels import LABEL_SCHEMA, unieke_naam, vul_eenmalig

contracts_col = EigenVerzameling(db["contracts"], persoonlijk=True)
contract_categories_col = EigenVerzameling(db["contract_categories"], persoonlijk=True)  # los van de categorieën van apparaten

CONTRACTS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["kind", "name", "prices", "renewal"],
        "properties": {
            "kind": {"enum": ["contract", "insurance", "subscription"]},
            "name": {"bsonType": "string", "minLength": 1},
            "category": {"bsonType": ["string", "null"]},
            "provider": {"bsonType": ["string", "null"]},
            "reference": {"bsonType": ["string", "null"]},
            "accountId": {"bsonType": ["objectId", "null"]},
            "prices": {
                "bsonType": "array",
                "minItems": 1,
                "items": {
                    "bsonType": "object",
                    "required": ["amount", "per", "since"],
                    "properties": {
                        "amount": {"bsonType": ["int", "long"], "minimum": 0},
                        "per": {"enum": ["month", "quarter", "year"]},
                        "since": {"bsonType": "date"},
                    },
                },
            },
            "startDate": {"bsonType": ["date", "null"]},
            "endDate": {"bsonType": ["date", "null"]},
            "renewal": {"enum": ["ends", "renews", "monthly"]},
            "renewEvery": {"bsonType": ["int", "long", "null"], "minimum": 1},
            "renewUnit": {"enum": ["months", "years", None]},
            "noticeEvery": {"bsonType": ["int", "long", "null"], "minimum": 1},
            "noticeUnit": {"enum": ["days", "weeks", "months", None]},
            "notes": {"bsonType": ["string", "null"]},
            "links": {"bsonType": "array"},
            "document": {"bsonType": ["object", "null"]},
            "taxKind": {"enum": ["pension", "gift", "care", "home", "bank", "other", None]},
            "taxPeriodic": {"bsonType": "bool"},
            "taxGift": {"bsonType": ["object", "null"]},
            "notified": {"bsonType": "array"},
            "archivedAt": {"bsonType": ["date", "null"]},
        },
    }
}

SCHEMAS = {"contract_categories": LABEL_SCHEMA, "contracts": CONTRACTS_SCHEMA}

# Waarmee de categorieën van vaste lasten beginnen. Daarna beheer je ze zelf via Instellingen.
STANDAARD_CATEGORIEEN_LASTEN = [
    "Wonen", "Energie", "Water", "Internet & telefoon", "Verzekeringen", "Zorg", "Vervoer", "Abonnementen", "Overig",
]


def klaarzetten() -> None:
    unieke_naam(contract_categories_col)
    contracts_col.ruw.create_index([("archivedAt", 1), ("accountId", 1)])


def beginwaarden() -> None:
    vul_eenmalig(contract_categories_col, STANDAARD_CATEGORIEEN_LASTEN + contracts_col.distinct("category"))
