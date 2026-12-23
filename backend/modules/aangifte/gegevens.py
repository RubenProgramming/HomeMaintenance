"""De verzameling van Aangifte: stukken voor de belastingaangifte, per jaar."""
from kern.database import db
from kern.huishouden import EigenVerzameling

tax_items_col = EigenVerzameling(db["tax_items"], persoonlijk=True)

TAX_ITEMS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["year", "kind", "title", "status", "documents"],
        "properties": {
            "year": {"bsonType": ["int", "long"], "minimum": 2000},
            "kind": {"enum": ["income", "pension", "gift", "care", "home", "bank", "other"]},
            "title": {"bsonType": "string", "minLength": 1},
            "counterparty": {"bsonType": ["string", "null"]},
            "amount": {"bsonType": ["int", "long", "null"], "minimum": 0},
            "date": {"bsonType": ["date", "null"]},
            "status": {"enum": ["expected", "received", "skipped"]},
            "recurring": {"bsonType": "bool"},
            "periodic": {"bsonType": "bool"},
            "notes": {"bsonType": ["string", "null"]},
            "documents": {"bsonType": "array"},
            "sourceId": {"bsonType": ["objectId", "null"]},
            "contractId": {"bsonType": ["objectId", "null"]},
            "linked": {"bsonType": "bool"},
            "calculatedAmount": {"bsonType": ["int", "long", "null"]},
            "amountOverride": {"bsonType": "bool"},
            "accountId": {"bsonType": ["objectId", "null"]},
            "jobId": {"bsonType": ["objectId", "null"]},
            "businessId": {"bsonType": ["objectId", "null"]},
            "calculatedBusiness": {"bsonType": ["object", "null"]},
            "asset": {"enum": ["bank", "investment", "other", "debt", None]},
            "box3": {"bsonType": ["object", "null"]},
            "gift": {"bsonType": ["object", "null"]},
            "income": {"enum": ["salary", "business", None]},
            "wage": {"bsonType": ["object", "null"]},
            "business": {"bsonType": ["object", "null"]},
        },
    }
}

SCHEMAS = {"tax_items": TAX_ITEMS_SCHEMA}


def klaarzetten() -> None:
    tax_items_col.ruw.create_index([("year", 1), ("kind", 1)])
    # Per jaar hoogstens één post per bron, ook als twee verzoeken tegelijk komen: een terugkerende
    # post (sourceId), een contract, een rekening, een loondienst en een eigen onderneming
    for bron in ("sourceId", "contractId", "accountId", "jobId", "businessId"):
        tax_items_col.ruw.create_index(
            [("year", 1), (bron, 1)], unique=True, partialFilterExpression={bron: {"$type": "objectId"}}
        )
