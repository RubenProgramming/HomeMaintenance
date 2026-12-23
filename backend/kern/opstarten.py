"""Bij het starten van de app: de database klaarzetten voor elke module."""
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError, OperationFailure

from kern.database import db, huishoudens_col, instellingen_col, omzettingen_col
from kern.huishouden import VELD, als
from kern.module import Module


def zet_schema(name: str, schema: dict):
    # Bij welk huishouden het hoort. Niet verplicht in het schema: tijdens een update draait de vorige
    # versie van de app nog even door, en die kent het veld niet (zie hoort_bij_eerste).
    regels = schema["$jsonSchema"]
    schema = {"$jsonSchema": {**regels, "properties": {**regels["properties"], VELD: {"bsonType": "objectId"}}}}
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


def hoort_bij_eerste(verzamelingen: list[str], huishouden: ObjectId) -> None:
    """Alles zonder huishouden is van het eerste: het stond er al, of de vorige versie van de app zette
    het erbij terwijl de nieuwe al startte. Daarom bij elke start."""
    for naam in verzamelingen:
        db[naam].update_many({VELD: {"$exists": False}}, {"$set": {VELD: huishouden}})
        db[naam].create_index(VELD)
    for opslag in OPSLAG:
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


OPSLAG = ("documenten", "handleidingen", "bestanden")  # GridFS


def zet_klaar(modules: list[Module]) -> None:
    huishouden = eerste_huishouden()
    zet_om("instellingen-per-huishouden", _instellingen_per_huishouden)
    hoort_bij_eerste([naam for m in modules for naam in m.schemas] + ["push_abonnementen"], huishouden)
    for module in modules:
        for naam, schema in module.schemas.items():
            zet_schema(naam, schema)
    for module in modules:
        for naam, functie in module.omzettingen.items():
            zet_om(naam, functie)
        module.klaarzetten()
    for ander in huishoudens_col.find({}, {"_id": 1}):
        with als(ander["_id"]):
            for module in modules:
                if module.beginwaarden:
                    module.beginwaarden()
