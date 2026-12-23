"""De verzamelingen van Mijn huis: apparaten, hun onderhoud en het logboek."""
from kern.bestanden import Bijlagen
from kern.database import db
from kern.huishouden import EigenOpslag, EigenVerzameling
from kern.labels import lijst_van, namen_van, verwijs, vul_eenmalig

assets_col = EigenVerzameling(db["assets"])
tasks_col = EigenVerzameling(db["tasks"])
logs_col = EigenVerzameling(db["logs"])
rooms_col = lijst_van("room")
categories_col = lijst_van("category")
# GridFS knipt grote bestanden in stukken, zodat ze in MongoDB passen
_bestanden = EigenOpslag(db, "bestanden")
handleidingen = Bijlagen("asset", EigenOpslag(db, "handleidingen"))  # hoogstens één per apparaat (PDF)
apparaatbestanden = Bijlagen("asset", _bestanden)                    # typeplaatje, garantiebewijs, ... (PDF of foto)
logfotos = Bijlagen("log", _bestanden)                               # foto's bij het logboek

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
            "previousDue": { "bsonType": ["date", "null"] }
        },
    }
}

ASSETS_SCHEMA = {
    "$jsonSchema": {
       "bsonType": "object",
       "required": ["name", "location"],
       "properties": {
         "location": { "bsonType": "string", "minLength": 1 },  # verplicht in het oude schema, zie docs/modules.md; niets leest het
         "name": { "bsonType": "string", "minLength": 1 },
         "categoryId": { "bsonType": ["objectId", "null"] },
         "roomIds": { "bsonType": "array", "items": { "bsonType": "objectId" } },
         "brand": { "bsonType": ["string", "null"]},
         "model": { "bsonType": ["string", "null"]},
         "installedAt": { "bsonType": ["date", "null"]},
         "specs":{ "bsonType": "object" },
         "links": { "bsonType": "array" },
         "archivedAt" : { "bsonType": ["date", "null"]}
        },
    }
}

SCHEMAS = {"tasks": TASKS_SCHEMA, "assets": ASSETS_SCHEMA, "logs": LOGS_SCHEMA}

# Waarmee de ruimtelijst begint. Daarna beheer je hem zelf via Instellingen.
STANDAARD_RUIMTES = [
    "Keuken", "Woonkamer", "Badkamer", "Toilet", "Slaapkamer", "Hal",
    "Zolder", "Kelder", "Berging", "Meterkast", "Tuin", "Dak & gevel",
]


def met_ruimtes(apparaten: list[dict]) -> list[dict]:
    """Bij elk apparaat de namen van de ruimtes (location is de eerste, de hoofdruimte) en de categorie."""
    ruimtes, categorieen = namen_van(rooms_col), namen_van(categories_col)
    uit = []
    for a in apparaten:
        namen = [ruimtes[i] for i in a.get("roomIds") or [] if i in ruimtes]
        uit.append({**a, "locations": namen, "location": namen[0] if namen else "", "category": categorieen.get(a.get("categoryId"))})
    return uit


def met_alles(apparaten: list[dict]) -> list[dict]:
    """Met ruimtes en categorie, de handleiding en de bestanden. Wat er van vóór `labels` en `files` nog in het
    apparaat zelf staat, telt niet meer."""
    ids = [a["_id"] for a in apparaten]
    boeken, bestanden = handleidingen.van(*ids), apparaatbestanden.van(*ids)
    return [
        {**a, "manual": next(reversed(boeken[a["_id"]]), None), "files": bestanden[a["_id"]]} for a in met_ruimtes(apparaten)
    ]


def met_fotos(logs: list[dict]) -> list[dict]:
    fotos = logfotos.van(*(r["_id"] for r in logs))
    return [{**r, "attachments": [f["fileId"] for f in fotos[r["_id"]]]} for r in logs]


HANDLEIDING_DETAILS = ("language", "firstPage", "lastPage", "scanned", "sourceUrl")


def klaarzetten() -> None:
    tasks_col.ruw.create_index([("archivedAt", 1), ("nextDue", 1)])
    logs_col.ruw.create_index([("assetId", 1), ("doneAt", -1)])
    handleidingen.neem_over(
        (a["_id"], {**a["manual"], "kind": "manual", "details": {v: a["manual"].get(v) for v in HANDLEIDING_DETAILS}})
        for a in assets_col.ruw.find({"manual.fileId": {"$exists": True}}, {"manual": 1})
    )
    apparaatbestanden.neem_over(
        (a["_id"], bestand) for a in assets_col.ruw.find({"files.0": {"$exists": True}}, {"files": 1}) for bestand in a["files"]
    )
    logfotos.neem_over(
        (r["_id"], {"fileId": file_id, "kind": "photo"})
        for r in logs_col.ruw.find({"attachments.0": {"$exists": True}}, {"attachments": 1}) for file_id in r["attachments"]
    )


def beginwaarden() -> None:
    vul_eenmalig(rooms_col, STANDAARD_RUIMTES, oud="rooms")
    vul_eenmalig(categories_col, [], oud="categories")
    verwijs(assets_col, rooms_col, "roomIds", lambda a: a.get("locations") or [a.get("location")], is_lijst=True)
    verwijs(assets_col, categories_col, "categoryId", lambda a: [a.get("category")])


def _kosten_in_centen() -> None:
    """Kosten in het logboek waren hele euro's; nu centen, net als bij vaste lasten en belasting."""
    logs_col.ruw.update_many({"cost": {"$type": "number"}}, [{"$set": {"cost": {"$toLong": {"$multiply": ["$cost", 100]}}}}])


OMZETTINGEN = {"log-kosten-in-centen": _kosten_in_centen}
