"""Bij het starten van de app: de database klaarzetten voor elke module."""
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError, OperationFailure

from kern import adviezen, boekingen, jaarregels, labels, personen, verstuurd
from kern.backup import HUIS_OPSLAG
from kern.bestanden import FILES_SCHEMA
from kern.database import (
    db,
    huishoudens_col,
    instellingen_col,
    leden_col,
    omzettingen_col,
    uitnodigingen_col,
)
from kern.huishouden import EIGENAAR, GEDEELD, VELD, als
from kern.module import Module

KERN_SCHEMAS = {
    "files": FILES_SCHEMA, "labels": labels.LABELS_SCHEMA, "notifications": verstuurd.NOTIFICATIONS_SCHEMA,
    "transactions": boekingen.TRANSACTIONS_SCHEMA, "people": personen.PEOPLE_SCHEMA, "rules": jaarregels.RULES_SCHEMA,
    "insights": adviezen.INSIGHTS_SCHEMA,
}


def zet_schema(name: str, schema: dict):
    # Bij welk huishouden het hoort. Niet verplicht in het schema: tijdens een update draait de vorige
    # versie van de app nog even door, en die kent het veld niet (zie hoort_bij_eerste).
    regels = schema["$jsonSchema"]
    van_wie = {VELD: {"bsonType": "objectId"}, EIGENAAR: {"bsonType": "objectId"}, GEDEELD: {"bsonType": "bool"}}
    schema = {"$jsonSchema": {**regels, "properties": {**regels["properties"], **van_wie}}}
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
        if weigert := _oude_eisen(name) - set(regels["required"]):
            # Dan zou elk nieuw gegeven geweigerd worden. Niet starten: de vorige versie blijft gewoon draaien.
            raise RuntimeError(f"Het oude schema van '{name}' eist nog {sorted(weigert)}: {reden}") from fout
        print(f"WAARSCHUWING: schema voor '{name}' niet ingesteld: {reden}", flush=True)


def _oude_eisen(name: str) -> set[str]:
    """Welke velden de database nu verplicht in deze verzameling."""
    opties = next((c.get("options") or {} for c in db.list_collections(filter={"name": name})), {})
    return set(((opties.get("validator") or {}).get("$jsonSchema") or {}).get("required") or [])


def zet_om(naam: str, functie) -> None:
    """Een omzetting van gegevens precies één keer uitvoeren. Het merkteken gaat er eerst in: start de
    app twee keer tegelijk (bijv. twee Cloud Run-instanties), dan zet maar één van de twee om."""
    try:
        omzettingen_col.insert_one({"_id": naam})
    except DuplicateKeyError:
        return
    functie()


def eerste_huishouden() -> ObjectId:
    """Het huishouden van wie de app al gebruikte voordat er huishoudens waren. Bestaat het nog niet,
    dan maken we het. Het _id staat bij de omzettingen, zodat twee instanties er samen maar één maken."""
    try:
        omzettingen_col.insert_one({"_id": "eerste-huishouden", VELD: ObjectId()})
    except DuplicateKeyError:
        pass
    huishouden = omzettingen_col.find_one({"_id": "eerste-huishouden"})[VELD]
    huishoudens_col.update_one(
        {"_id": huishouden}, {"$setOnInsert": {"name": "Ons huis", "createdAt": datetime.now(timezone.utc)}}, upsert=True
    )
    return huishouden


def eerste_persoon(huishouden: ObjectId) -> ObjectId:
    """Wie de app al gebruikte. Zolang inloggen niet aan staat (kern/wie.py) is iedereen deze persoon."""
    try:
        omzettingen_col.insert_one({"_id": "eerste-persoon", EIGENAAR: ObjectId()})
    except DuplicateKeyError:
        pass
    persoon = omzettingen_col.find_one({"_id": "eerste-persoon"})[EIGENAAR]
    leden_col.update_one(
        {"_id": persoon},
        {"$setOnInsert": {"email": None, "name": None, VELD: huishouden, "createdAt": datetime.now(timezone.utc)}},
        upsert=True,
    )
    return persoon


def hoort_bij_eerste_persoon(verzamelingen: list[str], persoon: ObjectId) -> None:
    """Hetzelfde als hoort_bij_eerste, voor alles wat van één persoon is."""
    for naam in verzamelingen:
        db[naam].update_many({EIGENAAR: {"$exists": False}}, {"$set": {EIGENAAR: persoon}})
    db["documenten.files"].update_many(
        {f"metadata.{EIGENAAR}": {"$exists": False}}, {"$set": {f"metadata.{EIGENAAR}": persoon}}
    )


def hoort_bij_eerste(verzamelingen: list[str], huishouden: ObjectId) -> None:
    """Alles zonder huishouden is van het eerste: het stond er al, of de vorige versie van de app zette
    het erbij terwijl de nieuwe al startte. Daarom bij elke start."""
    for naam in verzamelingen:
        db[naam].update_many({VELD: {"$exists": False}}, {"$set": {VELD: huishouden}})
        db[naam].create_index(VELD)
    for opslag in ("documenten", *HUIS_OPSLAG):
        bestanden = db[f"{opslag}.files"]
        # Los van elkaar: $set in metadata kan niet als metadata null is
        bestanden.update_many({"metadata": None}, {"$set": {"metadata": {}}})
        bestanden.update_many({f"metadata.{VELD}": {"$exists": False}}, {"$set": {f"metadata.{VELD}": huishouden}})


def _instellingen_per_huishouden() -> None:
    """Wat de app onthoudt stond er één keer in; nu per huishouden (zie kern/instellingen.py)."""
    huishouden = eerste_huishouden()
    for naam in ("dagelijks", "belasting", "backup"):
        if oud := instellingen_col.find_one({"_id": naam}):
            instellingen_col.replace_one({"_id": f"{naam}:{huishouden}"}, {**oud, "_id": f"{naam}:{huishouden}"}, upsert=True)


def _instellingen_per_persoon() -> None:
    huishouden = eerste_huishouden()
    persoon = eerste_persoon(huishouden)
    for naam in ("dagelijks", "belasting", "backup"):
        if oud := instellingen_col.find_one({"_id": f"{naam}:{huishouden}"}):
            instellingen_col.replace_one({"_id": f"{naam}:{persoon}"}, {**oud, "_id": f"{naam}:{persoon}"}, upsert=True)


def zet_klaar(modules: list[Module]) -> None:
    huishouden = eerste_huishouden()
    zet_om("instellingen-per-huishouden", _instellingen_per_huishouden)
    hoort_bij_eerste([naam for m in modules for naam in m.schemas] + ["push_abonnementen"], huishouden)
    persoon = eerste_persoon(huishouden)
    zet_om("instellingen-per-persoon", _instellingen_per_persoon)
    hoort_bij_eerste_persoon([naam for m in modules for naam in m.persoonlijk] + ["push_abonnementen"], persoon)
    leden_col.create_index("email", unique=True, partialFilterExpression={"email": {"$type": "string"}})
    leden_col.create_index(VELD)
    uitnodigingen_col.create_index("expiresAt", expireAfterSeconds=0)  # MongoDB ruimt verlopen uitnodigingen zelf op
    for naam, schema in [*KERN_SCHEMAS.items(), *(s for m in modules for s in m.schemas.items())]:
        zet_schema(naam, schema)
    labels.klaarzetten()
    verstuurd.klaarzetten()
    boekingen.klaarzetten()
    personen.klaarzetten()
    adviezen.klaarzetten()
    jaarregels.klaarzetten([r for m in modules for r in m.jaarregels])
    db["files"].create_index([("owner.id", 1), ("owner.type", 1)])
    db["files"].create_index(VELD)
    for module in modules:
        for naam, functie in module.omzettingen.items():
            zet_om(naam, functie)
        module.klaarzetten()
    for lid in leden_col.find({}, {VELD: 1}):
        with als(lid[VELD], lid["_id"]):
            begin(modules)


def begin(modules: list[Module]) -> None:
    """Waar de huidige persoon mee begint, zoals een lijst ruimtes. Staat er al iets, dan verandert er niets."""
    for module in modules:
        if module.beginwaarden:
            module.beginwaarden()
