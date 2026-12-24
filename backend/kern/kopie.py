"""Een kopie van alles wat van het huis is, voor wie uit elkaar gaat en allebei de apparaten wil houden.

Elke kopie krijgt een eigen _id, dat vastligt per origineel en huishouden. Stopt het halverwege, dan kan het
gewoon nog een keer. Alles wat naar een origineel verwijst (een taak naar zijn apparaat, een bestand naar zijn
taak) wijst in de kopie naar de kopie. Daarna staan de twee helemaal los van elkaar.
"""
import hashlib

from bson import ObjectId

from kern.backup import HUIS_OPSLAG
from kern.database import db
from kern.huishouden import EIGENAAR, VELD

PER_KEER = 16  # stukjes van een bestand (elk 255 kB) tegelijk in het geheugen


def _nieuw_id(origineel: ObjectId, nieuw: ObjectId) -> ObjectId:
    return ObjectId(hashlib.sha256(origineel.binary + nieuw.binary).digest()[:12])


def _verwijs(waarde, kopie_van: dict):
    """Elke verwijzing naar een origineel, waar die ook staat, wordt er een naar de kopie."""
    if isinstance(waarde, dict):
        return {k: _verwijs(v, kopie_van) for k, v in waarde.items()}
    if isinstance(waarde, list):
        return [_verwijs(v, kopie_van) for v in waarde]
    if isinstance(waarde, (ObjectId, str)):
        return kopie_van.get(waarde, waarde)
    return waarde


def _van_het_huis(verzamelingen: list[str], huis: ObjectId) -> dict[str, dict]:
    """verzameling -> wat daarin van het huis is (files en labels zijn deels van één persoon)."""
    return {
        **{naam: {VELD: huis} for naam in verzamelingen},
        **{naam: {VELD: huis, EIGENAAR: None} for naam in ("files", "labels")},
        **{f"{opslag}.files": {f"metadata.{VELD}": huis} for opslag in HUIS_OPSLAG},
    }


def maak(verzamelingen: list[str], oud: ObjectId, nieuw: ObjectId) -> None:
    docs = {naam: list(db[naam].find(zoek)) for naam, zoek in _van_het_huis(verzamelingen, oud).items()}
    kopie_van = {oud: nieuw}
    for lijst in docs.values():
        for doc in lijst:
            kopie = _nieuw_id(doc["_id"], nieuw)
            kopie_van.update({doc["_id"]: kopie, str(doc["_id"]): str(kopie)})
    # Eerst de inhoud van de bestanden, dan pas wat ernaar verwijst
    for opslag in HUIS_OPSLAG:
        for bestand in docs[f"{opslag}.files"]:
            _kopieer_inhoud(db[f"{opslag}.chunks"], bestand["_id"], kopie_van[bestand["_id"]])
    for naam, lijst in docs.items():
        for doc in lijst:
            kopie = _verwijs(doc, kopie_van)
            db[naam].replace_one({"_id": kopie["_id"]}, kopie, upsert=True)


def _kopieer_inhoud(chunks, origineel: ObjectId, kopie: ObjectId) -> None:
    chunks.delete_many({"files_id": kopie})  # van een eerdere poging
    groep = []
    for stukje in chunks.find({"files_id": origineel}).sort("n", 1).batch_size(PER_KEER):
        groep.append({"files_id": kopie, "n": stukje["n"], "data": stukje["data"]})
        if len(groep) == PER_KEER:
            chunks.insert_many(groep)
            groep = []
    if groep:
        chunks.insert_many(groep)


def gooi_weg(verzamelingen: list[str], oud: ObjectId, nieuw: ObjectId) -> None:
    """De kopie weer opruimen als hij niet afkwam. Gaat de originelen langs, dus er kan nooit iets anders mee weg."""
    for naam, zoek in _van_het_huis(verzamelingen, oud).items():
        kopieen = [_nieuw_id(doc["_id"], nieuw) for doc in db[naam].find(zoek, {"_id": 1})]
        if naam.endswith(".files"):
            db[naam.replace(".files", ".chunks")].delete_many({"files_id": {"$in": kopieen}})
        db[naam].delete_many({"_id": {"$in": kopieen}})
