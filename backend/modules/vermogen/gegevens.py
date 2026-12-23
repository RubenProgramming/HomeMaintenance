"""De verzamelingen van Vermogen: rekeningen, beleggingen, bezit en schulden, en hun standen."""
from kern.database import db
from kern.huishouden import EigenVerzameling
from kern.labels import unieke_naam

accounts_col = EigenVerzameling(db["accounts"], persoonlijk=True)
balances_col = EigenVerzameling(db["balances"], persoonlijk=True)  # zie standen.py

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
            "order": {"bsonType": ["int", "long"]},
        },
    }
}

BALANCES_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["accountId", "date", "amount"],
        "properties": {
            "accountId": {"bsonType": "objectId"},
            "date": {"bsonType": "date"},
            "amount": {"bsonType": ["int", "long"], "minimum": 0},  # een schuld ook positief: de soort bepaalt het teken
        },
    }
}

SCHEMAS = {"accounts": ACCOUNTS_SCHEMA, "balances": BALANCES_SCHEMA}


def klaarzetten() -> None:
    unieke_naam(accounts_col)
    balances_col.ruw.create_index([("accountId", 1), ("date", 1)], unique=True)
