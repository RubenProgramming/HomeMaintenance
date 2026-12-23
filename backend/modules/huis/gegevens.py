"""De verzamelingen van Mijn huis: apparaten, hun onderhoud en het logboek."""
from gridfs import GridFSBucket

from kern.database import NAAM_COLLATIE, db
from kern.labels import LABEL_SCHEMA, vul_eenmalig

assets_col = db["assets"]
tasks_col = db["tasks"]
logs_col = db["logs"]
rooms_col = db["rooms"]
categories_col = db["categories"]
# Geüploade handleidingen (PDF). GridFS knipt grote bestanden in stukken, zodat ze in MongoDB passen.
handleidingen = GridFSBucket(db, bucket_name="handleidingen")
# Bestanden bij apparaten (typeplaatje, garantiebewijs) en foto's bij het logboek (PDF of foto).
# metadata.assetId staat er altijd bij, zodat definitief verwijderen alles van een apparaat vindt.
bestanden = GridFSBucket(db, bucket_name="bestanden")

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

SCHEMAS = {
    "tasks": TASKS_SCHEMA, "assets": ASSETS_SCHEMA, "logs": LOGS_SCHEMA,
    "rooms": LABEL_SCHEMA, "categories": LABEL_SCHEMA,
}

# Waarmee de ruimtelijst begint. Daarna beheer je hem zelf via Instellingen.
STANDAARD_RUIMTES = [
    "Keuken", "Woonkamer", "Badkamer", "Toilet", "Slaapkamer", "Hal",
    "Zolder", "Kelder", "Berging", "Meterkast", "Tuin", "Dak & gevel",
]


def klaarzetten() -> None:
    # Uniek, zonder op hoofdletters te letten: "keuken" naast "Keuken" kan niet
    rooms_col.create_index("name", unique=True, collation=NAAM_COLLATIE)
    categories_col.create_index("name", unique=True, collation=NAAM_COLLATIE)
    tasks_col.create_index([("archivedAt", 1), ("nextDue", 1)])
    logs_col.create_index([("assetId", 1), ("doneAt", -1)])

    # Meerdere ruimtes per apparaat: oudere apparaten hebben alleen "location"
    assets_col.update_many({"locations": {"$exists": False}}, [{"$set": {"locations": ["$location"]}}])

    # Eerste keer: standaardruimtes + alles wat bestaande apparaten al gebruiken
    vul_eenmalig(rooms_col, STANDAARD_RUIMTES + assets_col.distinct("location"))
    vul_eenmalig(categories_col, assets_col.distinct("category"))


def _kosten_in_centen() -> None:
    """Kosten in het logboek waren hele euro's; nu centen, net als bij vaste lasten en belasting."""
    logs_col.update_many({"cost": {"$type": "number"}}, [{"$set": {"cost": {"$toLong": {"$multiply": ["$cost", 100]}}}}])


OMZETTINGEN = {"log-kosten-in-centen": _kosten_in_centen}
