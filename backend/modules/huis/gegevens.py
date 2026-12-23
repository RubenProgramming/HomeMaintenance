"""De verzamelingen van Mijn huis: apparaten, hun onderhoud en het logboek."""
from kern.database import db
from kern.huishouden import EigenOpslag, EigenVerzameling
from kern.labels import LABEL_SCHEMA, unieke_naam, vul_eenmalig

assets_col = EigenVerzameling(db["assets"])
tasks_col = EigenVerzameling(db["tasks"])
logs_col = EigenVerzameling(db["logs"])
rooms_col = EigenVerzameling(db["rooms"])
categories_col = EigenVerzameling(db["categories"])
# Geüploade handleidingen (PDF). GridFS knipt grote bestanden in stukken, zodat ze in MongoDB passen.
handleidingen = EigenOpslag(db, "handleidingen")
# Bestanden bij apparaten (typeplaatje, garantiebewijs) en foto's bij het logboek (PDF of foto).
# metadata.assetId staat er altijd bij, zodat definitief verwijderen alles van een apparaat vindt.
bestanden = EigenOpslag(db, "bestanden")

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
    unieke_naam(rooms_col)
    unieke_naam(categories_col)
    tasks_col.ruw.create_index([("archivedAt", 1), ("nextDue", 1)])
    logs_col.ruw.create_index([("assetId", 1), ("doneAt", -1)])

    # Meerdere ruimtes per apparaat: oudere apparaten hebben alleen "location"
    assets_col.ruw.update_many({"locations": {"$exists": False}}, [{"$set": {"locations": ["$location"]}}])


def beginwaarden() -> None:
    # Eerste keer: standaardruimtes + alles wat bestaande apparaten al gebruiken
    vul_eenmalig(rooms_col, STANDAARD_RUIMTES + assets_col.distinct("location"))
    vul_eenmalig(categories_col, assets_col.distinct("category"))


def _kosten_in_centen() -> None:
    """Kosten in het logboek waren hele euro's; nu centen, net als bij vaste lasten en belasting."""
    logs_col.ruw.update_many({"cost": {"$type": "number"}}, [{"$set": {"cost": {"$toLong": {"$multiply": ["$cost", 100]}}}}])


OMZETTINGEN = {"log-kosten-in-centen": _kosten_in_centen}
