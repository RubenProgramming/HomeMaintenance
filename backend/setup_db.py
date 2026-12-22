from pymongo.errors import DuplicateKeyError, OperationFailure

from database import db, tasks_col, logs_col, assets_col, rooms_col, categories_col, contract_categories_col, accounts_col, contracts_col, tax_items_col, NAAM_COLLATIE

TASKS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["assetId", "title", "every", "unit", "nextDue"],
        "properties": {
            "assetId": {"bsonType": "objectId"},
            "title": {"bsonType": "string", "minLength": 1},
            "every": {"bsonType": "number", "minimum": 1},
            "unit": {"enum": ["days", "weeks", "months", "years"]},
            "nextDue": {"bsonType": "date"},
            "notes": {"bsonType": ["string", "null"]},
            "links": {"bsonType": "array"},
            "manualPage": {"bsonType": ["int", "long", "null"], "minimum": 1},
            "archivedAt": {"bsonType": ["date", "null"]},
        },
    }
}

LOGS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["assetId", "doneAt"],
        "properties": {
            "taskId": { "bsonType": ["objectId", "null"] },
            "assetId": { "bsonType": "objectId" },
            "title": { "bsonType": ["string", "null"] },
            "doneAt": { "bsonType": "date" },
            "performedBy": { "bsonType": ["string", "null"] },
            "cost": { "bsonType": ["int", "long", "null"], "minimum": 0 },
            "notes": { "bsonType": ["string", "null"] },
            "attachments": { "bsonType": "array"},
            "previousDue": { "bsonType": ["date", "null"] }
        },
    }
}

ASSETS_SCHEMA = {
    "$jsonSchema": {
       "bsonType": "object",
       "required": ["name", "location"],
       "properties": {
         "name": { "bsonType": "string", "minLength": 1 },
         "category": { "bsonType": ["string", "null"] },
         "location": { "bsonType": "string", "minLength": 1 },
         "locations": { "bsonType": "array", "minItems": 1, "items": { "bsonType": "string", "minLength": 1 } },
         "brand": { "bsonType": ["string", "null"]},
         "model": { "bsonType": ["string", "null"]},
         "installedAt": { "bsonType": ["date", "null"]},
         "specs":{ "bsonType": "object" },
         "links": { "bsonType": "array" },
         "manual": { "bsonType": ["object", "null"] },
         "files": { "bsonType": "array" },
         "archivedAt" : { "bsonType": ["date", "null"]}
        },
    }
}

LABEL_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["name", "order"],
        "properties": {
            "name": {"bsonType": "string", "minLength": 1},
            "order": {"bsonType": ["int", "long"]},
            "icon": {"bsonType": ["string", "null"]},
        },
    }
}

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

# Waarmee de categorieën van vaste lasten beginnen. Daarna beheer je ze zelf via Instellingen.
STANDAARD_CATEGORIEEN_LASTEN = [
    "Wonen", "Energie", "Water", "Internet & telefoon", "Verzekeringen", "Zorg", "Vervoer", "Abonnementen", "Overig",
]

# Waarmee de ruimtelijst begint. Daarna beheer je hem zelf via Instellingen.
STANDAARD_RUIMTES = [
    "Keuken", "Woonkamer", "Badkamer", "Toilet", "Slaapkamer", "Hal",
    "Zolder", "Kelder", "Berging", "Meterkast", "Tuin", "Dak & gevel",
]


def vul_eenmalig(col, namen):
    """Lege lijst? Dan vullen, zonder dubbele (hoofdletterongevoelig)."""
    if col.estimated_document_count() > 0:
        return
    gezien = {}
    for naam in namen:
        if naam and naam.strip() and naam.strip().lower() not in gezien:
            gezien[naam.strip().lower()] = naam.strip()
    if gezien:
        col.insert_many([{"name": n, "order": i} for i, n in enumerate(gezien.values())])


def apply_schema(name: str, schema: dict):
    try:
        if name in db.list_collection_names():
            db.command("collMod", name, validator=schema,
                       validationLevel="strict", validationAction="error")
        else:
            db.create_collection(name, validator=schema,
                                 validationLevel="strict", validationAction="error")
    except OperationFailure as fout:
        # Bijv. op MongoDB Atlas: een gebruiker met alleen "readWrite" mag geen collMod doen.
        # Het schema is een extra vangnet (Pydantic controleert de invoer al), dus de app
        # start gewoon door. Geef de gebruiker de rol dbAdmin op "onderhoud" om het wél te zetten.
        reden = "geen rechten (rol dbAdmin nodig)" if fout.code == 13 else (fout.details or {}).get("codeName", fout.code)
        print(f"WAARSCHUWING: schema voor '{name}' niet ingesteld: {reden}", flush=True)


def init_db():
    apply_schema("tasks", TASKS_SCHEMA)
    apply_schema("assets", ASSETS_SCHEMA)
    apply_schema("logs", LOGS_SCHEMA)
    apply_schema("rooms", LABEL_SCHEMA)
    apply_schema("categories", LABEL_SCHEMA)
    apply_schema("contract_categories", LABEL_SCHEMA)
    apply_schema("accounts", ACCOUNTS_SCHEMA)
    apply_schema("contracts", CONTRACTS_SCHEMA)
    apply_schema("tax_items", TAX_ITEMS_SCHEMA)
    apply_schema("jobs", JOBS_SCHEMA)
    apply_schema("businesses", BUSINESSES_SCHEMA)

    # Uniek, zonder op hoofdletters te letten: "keuken" naast "Keuken" kan niet
    rooms_col.create_index("name", unique=True, collation=NAAM_COLLATIE)
    categories_col.create_index("name", unique=True, collation=NAAM_COLLATIE)
    contract_categories_col.create_index("name", unique=True, collation=NAAM_COLLATIE)
    accounts_col.create_index("name", unique=True, collation=NAAM_COLLATIE)

    # Meerdere ruimtes per apparaat: oudere apparaten hebben alleen "location" (eenmalig omzetten)
    assets_col.update_many({"locations": {"$exists": False}}, [{"$set": {"locations": ["$location"]}}])

    # Kosten in het logboek waren hele euro's; nu centen, net als bij vaste lasten en belasting.
    # Eenmalig omzetten (x100). Het merkteken gaat er eerst in: start de app twee keer tegelijk
    # (bijv. twee Cloud Run-instanties), dan zet maar één van de twee om.
    try:
        db["meta"].insert_one({"_id": "log-kosten-in-centen"})
    except DuplicateKeyError:
        pass
    else:
        logs_col.update_many({"cost": {"$type": "number"}}, [{"$set": {"cost": {"$toLong": {"$multiply": ["$cost", 100]}}}}])

    # Eerste keer: standaardruimtes + alles wat bestaande apparaten al gebruiken
    vul_eenmalig(rooms_col, STANDAARD_RUIMTES + assets_col.distinct("location"))
    vul_eenmalig(categories_col, assets_col.distinct("category"))
    vul_eenmalig(contract_categories_col, STANDAARD_CATEGORIEEN_LASTEN + contracts_col.distinct("category"))

    tasks_col.create_index([("archivedAt", 1), ("nextDue", 1)])
    logs_col.create_index([("assetId", 1), ("doneAt", -1)])
    contracts_col.create_index([("archivedAt", 1), ("accountId", 1)])
    tax_items_col.create_index([("year", 1), ("kind", 1)])
    # Een terugkerende post staat per jaar maar één keer klaar (ook als twee verzoeken tegelijk komen)
    tax_items_col.create_index(
        [("year", 1), ("sourceId", 1)], unique=True, partialFilterExpression={"sourceId": {"$type": "objectId"}}
    )
    # Een contract uit Vaste lasten staat per jaar maar één keer bij Belasting
    tax_items_col.create_index(
        [("year", 1), ("contractId", 1)], unique=True, partialFilterExpression={"contractId": {"$type": "objectId"}}
    )
    # Een rekening uit Vermogen ook
    tax_items_col.create_index(
        [("year", 1), ("accountId", 1)], unique=True, partialFilterExpression={"accountId": {"$type": "objectId"}}
    )
    # En een loondienst heeft één jaaropgave per jaar
    tax_items_col.create_index(
        [("year", 1), ("jobId", 1)], unique=True, partialFilterExpression={"jobId": {"$type": "objectId"}}
    )
    # Net als een eigen onderneming
    tax_items_col.create_index(
        [("year", 1), ("businessId", 1)], unique=True, partialFilterExpression={"businessId": {"$type": "objectId"}}
    )
