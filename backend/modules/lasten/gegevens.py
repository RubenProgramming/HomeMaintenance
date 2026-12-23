"""De verzamelingen van Vaste lasten: contracten, verzekeringen en abonnementen."""
from kern.bestanden import Bijlagen
from kern.database import db, documenten
from kern.huishouden import EigenVerzameling
from kern.labels import lijst_van, namen_van, verwijs, vul_eenmalig
from kern.verstuurd import onthoud

contracts_col = EigenVerzameling(db["contracts"], persoonlijk=True)
contract_categories_col = lijst_van("contract_category", persoonlijk=True)  # los van de categorieën van apparaten
polissen = Bijlagen("contract", documenten)  # de polis of het contract zelf, hoogstens één

CONTRACTS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["kind", "name", "prices", "renewal"],
        "properties": {
            "kind": {"enum": ["contract", "insurance", "subscription"]},
            "name": {"bsonType": "string", "minLength": 1},
            "categoryId": {"bsonType": ["objectId", "null"]},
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
            "taxKind": {"enum": ["pension", "gift", "care", "home", "bank", "other", None]},
            "taxPeriodic": {"bsonType": "bool"},
            "taxGift": {"bsonType": ["object", "null"]},
            "archivedAt": {"bsonType": ["date", "null"]},
        },
    }
}

SCHEMAS = {"contracts": CONTRACTS_SCHEMA}

# Waarmee de categorieën van vaste lasten beginnen. Daarna beheer je ze zelf via Instellingen.
STANDAARD_CATEGORIEEN_LASTEN = [
    "Wonen", "Energie", "Water", "Internet & telefoon", "Verzekeringen", "Zorg", "Vervoer", "Abonnementen", "Overig",
]


def met_alles(contracten: list[dict]) -> list[dict]:
    """Bij elk contract de naam van de categorie en het document. Wat er van vóór `labels` en `files` nog in het
    contract zelf staat, telt niet meer."""
    namen, documenten_bij = namen_van(contract_categories_col), polissen.van(*(c["_id"] for c in contracten))
    return [
        {**c, "category": namen.get(c.get("categoryId")), "document": next(reversed(documenten_bij[c["_id"]]), None)}
        for c in contracten
    ]


def meldingsleutel(contract_id, sleutel: str = "") -> str:
    return f"contract:{contract_id}:{sleutel}"


def klaarzetten() -> None:
    polissen.neem_over(
        (c["_id"], c["document"]) for c in contracts_col.ruw.find({"document.fileId": {"$exists": True}}, {"document": 1})
    )
    contracts_col.ruw.create_index([("archivedAt", 1), ("accountId", 1)])


def beginwaarden() -> None:
    vul_eenmalig(contract_categories_col, STANDAARD_CATEGORIEEN_LASTEN, oud="contract_categories")
    verwijs(contracts_col, contract_categories_col, "categoryId", lambda c: [c.get("category")])
    # Verstuurde meldingen stonden eerst in het contract
    onthoud(meldingsleutel(c["_id"], s) for c in contracts_col.find({"notified.0": {"$exists": True}}) for s in c["notified"])
