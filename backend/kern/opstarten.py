"""Bij het starten van de app: de database klaarzetten voor elke module."""
from pymongo.errors import DuplicateKeyError, OperationFailure

from kern.database import db, omzettingen_col
from kern.module import Module


def zet_schema(name: str, schema: dict):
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


def zet_klaar(modules: list[Module]) -> None:
    for module in modules:
        for naam, schema in module.schemas.items():
            zet_schema(naam, schema)
    for module in modules:
        for naam, functie in module.omzettingen.items():
            zet_om(naam, functie)
        module.klaarzetten()
