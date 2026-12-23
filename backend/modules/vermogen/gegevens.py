"""De verzameling van Vermogen: rekeningen, beleggingen, bezit en schulden."""
from kern.database import db
from kern.huishouden import EigenVerzameling
from kern.labels import unieke_naam

accounts_col = EigenVerzameling(db["accounts"], persoonlijk=True)

ACCOUNTS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["name", "order"],
        "properties": {
            "name": {"bsonType": "string", "minLength": 1},
            "type": {"enum": ["payment", "savings", "investment", "crypto", "lent", "property", "other", "debt", "home", "mortgage", "pension"]},
            "provider": {"bsonType": ["string", "null"]},
            "number": {"bsonType": ["string", "null"]},
            "last4": {"bsonType": ["string", "null"], "pattern": "^[0-9]{4}$"},
            "closedAt": {"bsonType": ["date", "null"]},
            "notes": {"bsonType": ["string", "null"]},
            "balances": {
                "bsonType": "array",
                "items": {
                    "bsonType": "object",
                    "required": ["date", "amount"],
                    "properties": {"date": {"bsonType": "date"}, "amount": {"bsonType": ["int", "long"], "minimum": 0}},
                },
            },
            "order": {"bsonType": ["int", "long"]},
        },
    }
}

SCHEMAS = {"accounts": ACCOUNTS_SCHEMA}


def klaarzetten() -> None:
    unieke_naam(accounts_col)
