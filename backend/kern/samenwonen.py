"""Bij een huishouden komen, en er weer uit gaan.

Wat van het huishouden is (apparaten, onderhoud) wordt van jullie samen. Wat persoonlijk is gaat met de
persoon mee en blijft privé, tot die het zelf deelt.

Een verhuizing kan halverwege stoppen (geen verbinding). Daarom wisselt de persoon zelf pas als laatste van
huishouden: tot dan kun je het gewoon nog een keer doen, en gaat hij verder waar hij was.
"""
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import HTTPException
from pymongo.errors import PyMongoError

from kern import kopie, personen
from kern.backup import GEMENGD, HUIS_OPSLAG, KERN_EIGEN
from kern.database import NAAM_COLLATIE, db, huishoudens_col, leden_col
from kern.huishouden import EIGENAAR, GEDEELD, VELD, als
from kern.labels import vervang
from kern.opstarten import begin


def _modules():
    from modules import MODULES  # pas hier: de modules gebruiken zelf ook de kern

    return MODULES


def _persoonlijk() -> list[str]:
    return [naam for m in _modules() for naam in m.persoonlijk] + list(KERN_EIGEN)


def _van_huis() -> list[str]:
    return [naam for m in _modules() for naam in m.schemas if naam not in m.persoonlijk]


def _neem_mee(persoon: ObjectId, oud: ObjectId, nieuw: ObjectId, **zet) -> None:
    """Alles van deze persoon naar het nieuwe huishouden."""
    for naam in _persoonlijk():
        db[naam].update_many({VELD: oud, EIGENAAR: persoon}, {"$set": {VELD: nieuw, **zet}})
    for naam in GEMENGD:
        db[naam].update_many({VELD: oud, EIGENAAR: persoon}, {"$set": {VELD: nieuw}})
    db["documenten.files"].update_many(
        {f"metadata.{VELD}": oud, f"metadata.{EIGENAAR}": persoon}, {"$set": {f"metadata.{VELD}": nieuw}}
    )


def _maak_los(lid: dict) -> None:
    with als(lid[VELD], lid["_id"]):
        for module in _modules():
            if module.uit_elkaar:
                module.uit_elkaar()


def voeg_labels_samen(lijst: str, verwijst: list[tuple[str, str, bool]], oud: ObjectId, nieuw: ObjectId) -> None:
    """Een lijst met namen (ruimtes, categorieën) laten opgaan in die van het nieuwe huishouden. Bestaat een naam
    daar al, dan verwijzen de apparaten voortaan daarnaar. verwijst: (verzameling, veld, is_lijst)."""
    labels = db["labels"]
    van_nieuw, van_oud = ({VELD: huis, EIGENAAR: None, "list": lijst} for huis in (nieuw, oud))
    laatste = labels.find_one(van_nieuw, sort=[("order", -1)])
    plek = laatste["order"] + 1 if laatste else 0
    for label in list(labels.find(van_oud).sort("order", 1)):
        bestaat = labels.find_one({**van_nieuw, "name": label["name"]}, collation=NAAM_COLLATIE)
        gebruikt = any(db[col].count_documents({VELD: oud, veld: label["_id"]}, limit=1) for col, veld, _ in verwijst)
        if not bestaat and gebruikt:
            labels.update_one({"_id": label["_id"]}, {"$set": {VELD: nieuw, "order": plek}})
            plek += 1
            continue
        # Nergens gebruikt, zoals de meeste ruimtes waar elk huishouden mee begint: die hoeft niet mee
        if bestaat and gebruikt:
            for col, veld, is_lijst in verwijst:
                vervang(db[col], veld, is_lijst, label["_id"], bestaat["_id"])
        labels.delete_one({"_id": label["_id"]})


def _huis_mee(oud: ObjectId, nieuw: ObjectId) -> None:
    """Alles van het huis naar het nieuwe huishouden, behalve de labels."""
    for naam in _van_huis():
        db[naam].update_many({VELD: oud}, {"$set": {VELD: nieuw}})
    db["files"].update_many({VELD: oud, EIGENAAR: None}, {"$set": {VELD: nieuw}})
    for opslag in HUIS_OPSLAG:
        db[f"{opslag}.files"].update_many({f"metadata.{VELD}": oud}, {"$set": {f"metadata.{VELD}": nieuw}})


def sluit_aan(lid: dict, nieuw: ObjectId) -> None:
    """Deze persoon komt bij het nieuwe huishouden, met zijn eigen gegevens (privé). Woonde hij alleen, dan
    komen zijn apparaten en onderhoud ook mee."""
    oud = lid[VELD]
    if oud == nieuw:
        raise HTTPException(status_code=409, detail="Je zit al in dit huishouden")
    _maak_los(lid)
    alleen = leden_col.count_documents({VELD: oud}) == 1
    if alleen:
        for module in _modules():
            for naam, verwijst in module.labels.items():
                voeg_labels_samen(naam, verwijst, oud, nieuw)
        _huis_mee(oud, nieuw)
    personen.neem_mee(lid["_id"], oud, nieuw, iedereen=alleen)
    _neem_mee(lid["_id"], oud, nieuw, **{GEDEELD: False})
    leden_col.update_one({"_id": lid["_id"]}, {"$set": {VELD: nieuw}})
    if alleen and not leden_col.count_documents({VELD: oud}):
        huishoudens_col.delete_one({"_id": oud})


def ga_weg(lid: dict, huis: str = "stay") -> None:
    """Uit het huishouden, naar een nieuw van jezelf. Je eigen gegevens gaan mee en zijn weer privé.

    huis: wat er met de apparaten en het onderhoud gebeurt.
    - stay: ze blijven bij wie er achterblijft
    - take: ze gaan mee, en wie achterblijft begint leeg
    - both: iedereen houdt ze; jij krijgt een kopie (kern/kopie.py)
    """
    oud = lid[VELD]
    if leden_col.count_documents({VELD: oud}) < 2:
        raise HTTPException(status_code=409, detail="Je bent de enige in dit huishouden")
    # Vast id per persoon en huishouden, en een vaste keuze: stopt het halverwege, dan gaat het de volgende keer
    # verder waar het was. Een andere keuze zou dan de ene helft verhuizen en de andere kopiëren.
    bezig, huis = lid.get("leavingTo") or ObjectId(), lid.get("leavingWith") or huis
    leden_col.update_one({"_id": lid["_id"]}, {"$set": {"leavingTo": bezig, "leavingWith": huis}})
    if huis == "both":
        _kopieer_huis(lid, oud, bezig)
    _maak_los(lid)
    huishoudens_col.update_one(
        {"_id": bezig}, {"$setOnInsert": {"name": "Ons huis", "createdAt": datetime.now(timezone.utc)}}, upsert=True
    )
    if huis == "take":
        _huis_mee(oud, bezig)
        db["labels"].update_many({VELD: oud, EIGENAAR: None}, {"$set": {VELD: bezig}})
    personen.neem_mee(lid["_id"], oud, bezig, iedereen=False)
    _neem_mee(lid["_id"], oud, bezig, **{GEDEELD: False})
    leden_col.update_one({"_id": lid["_id"]}, {"$set": {VELD: bezig}, "$unset": {"leavingTo": "", "leavingWith": ""}})
    with als(bezig, lid["_id"]):
        begin(_modules())
    if huis == "take":  # wie achterblijft begint weer met de standaardruimtes
        with als(oud, leden_col.find_one({VELD: oud})["_id"]):
            begin(_modules())


def _kopieer_huis(lid: dict, oud: ObjectId, nieuw: ObjectId) -> None:
    """Lukt het niet, bijvoorbeeld omdat de database vol is, dan blijft alles zoals het was."""
    try:
        kopie.maak(_van_huis(), oud, nieuw)
    except PyMongoError as fout:
        kopie.gooi_weg(_van_huis(), oud, nieuw)
        leden_col.update_one({"_id": lid["_id"]}, {"$unset": {"leavingWith": ""}})
        raise HTTPException(status_code=503, detail="Het kopiëren van de apparaten lukte niet. Er is niets veranderd. Probeer het later nog eens.") from fout
