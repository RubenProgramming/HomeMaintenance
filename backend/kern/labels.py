"""Lijsten met namen: ruimtes, categorieën van apparaten en categorieën van vaste lasten.

Alle lijsten staan in één verzameling, `labels`; het veld `list` zegt bij welke lijst een naam hoort. Een
apparaat of contract verwijst naar het _id. Een naam staat dus op één plek, en hernoemen is één wijziging.
De app werkt met namen: wat eruit gaat krijgt de naam erbij (met_namen), en wat erin komt wordt een
verwijzing (label_id).
"""
from collections.abc import Callable
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, HTTPException
from pymongo.errors import DuplicateKeyError

from kern.database import NAAM_COLLATIE, db
from kern.helpers import find_or_404, parse_object_id
from kern.huishouden import EIGENAAR, VELD, EigenVerzameling
from kern.modellen import Label, LabelUpdate, LabelWrite

LABELS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["list", "name", "order"],
        "properties": {
            "list": {"bsonType": "string", "minLength": 1},
            "name": {"bsonType": "string", "minLength": 1},
            "order": {"bsonType": ["int", "long"]},
            "icon": {"bsonType": ["string", "null"]},
        },
    }
}


def lijst_van(naam: str, persoonlijk: bool = False) -> EigenVerzameling:
    """Eén lijst uit `labels`, bijvoorbeeld de ruimtes."""
    return EigenVerzameling(db["labels"], persoonlijk=persoonlijk, vast={"list": naam})


def unieke_naam(col) -> None:
    """Een naam maar één keer per huishouden (of per persoon, als het persoonlijk is), zonder op
    hoofdletters te letten: "keuken" naast "Keuken" kan niet."""
    van = [(VELD, 1), (EIGENAAR, 1)] if col.persoonlijk else [(VELD, 1)]
    nieuw = col.ruw.create_index([*van, ("name", 1)], unique=True, collation=NAAM_COLLATIE)
    # Hiervoor was de naam uniek in de hele database, of in het hele huishouden
    for oud in ("name_1", f"{VELD}_1_name_1"):
        if oud != nieuw and oud in col.ruw.index_information():
            col.ruw.drop_index(oud)


def klaarzetten() -> None:
    """Elke naam één keer per lijst. De ruimtes van het huis hebben geen eigenaar; dat telt als dezelfde."""
    db["labels"].create_index([(VELD, 1), (EIGENAAR, 1), ("list", 1), ("name", 1)], unique=True, collation=NAAM_COLLATIE)


def vul_eenmalig(col, standaard: list[str], oud: str) -> None:
    """Lege lijst? Dan vullen: met de lijst van vóór `labels` (verzameling oud), of anders met de standaardnamen."""
    if col.count_documents({}, limit=1) > 0:
        return
    # movedAt: al een keer overgezet. Gooide je daarna alles weg, dan komt het niet terug.
    oude_lijst, nog_niet = EigenVerzameling(db[oud], persoonlijk=col.persoonlijk), {"movedAt": None}
    was = list(oude_lijst.find(nog_niet).sort("order", 1))
    # Met hetzelfde _id, zodat een adres als /rooms/<id> blijft werken
    for label in was or [{"name": naam, "order": i} for i, naam in enumerate(standaard)]:
        try:
            col.insert_one({veld: label[veld] for veld in ("_id", "name", "order", "icon") if veld in label})
        except DuplicateKeyError:
            pass  # de app start twee keer tegelijk
    oude_lijst.update_many(nog_niet, {"$set": {"movedAt": datetime.now(timezone.utc)}})


def label_id(col, naam: str | None) -> ObjectId | None:
    """Het _id bij deze naam. Nieuw (bijv. vrij ingetypt bij een apparaat)? Dan komt hij in de lijst."""
    naam = (naam or "").strip()
    if not naam:
        return None
    if bestaand := col.find_one({"name": naam}, collation=NAAM_COLLATIE):
        return bestaand["_id"]
    try:
        return col.insert_one({"name": naam, "order": volgende_order(col)}).inserted_id
    except DuplicateKeyError:
        return col.find_one({"name": naam}, collation=NAAM_COLLATIE)["_id"]  # tegelijk toegevoegd


def label_ids(col, namen: list[str]) -> list[ObjectId]:
    """Hetzelfde voor meer namen; de volgorde blijft en dubbele vallen weg."""
    return list(dict.fromkeys(i for naam in namen if (i := label_id(col, naam))))


def namen_van(col) -> dict[ObjectId, str]:
    return {label["_id"]: label["name"] for label in col.find()}


def verwijs(doel_col, col, id_veld: str, oude_namen: Callable[[dict], list[str]], is_lijst: bool = False) -> None:
    """Bij het opstarten: alles wat nog een naam bewaart (van vóór `labels`) krijgt de verwijzing. Mag vaker."""
    for doc in list(doel_col.find({id_veld: {"$exists": False}})):
        ids = label_ids(col, oude_namen(doc))
        doel_col.update_one({"_id": doc["_id"]}, {"$set": {id_veld: ids if is_lijst else next(iter(ids), None)}})


def volgende_order(col):
    laatste = col.find_one(sort=[("order", -1)])
    return (laatste["order"] + 1) if laatste else 0


def vervang(doel_col, veld: str, is_lijst: bool, oud: ObjectId, nieuw: ObjectId | None) -> None:
    """Alles wat naar oud verwijst, verwijst daarna naar nieuw (None = nergens meer naar)."""
    if not is_lijst:
        doel_col.update_many({veld: oud}, {"$set": {veld: nieuw}})
        return
    for doc in list(doel_col.find({veld: oud}, {veld: 1})):
        ids = [nieuw if i == oud else i for i in doc[veld]]
        ids = list(dict.fromkeys(i for i in ids if i))  # stond nieuw er al bij, dan één keer
        doel_col.update_one({"_id": doc["_id"]}, {"$set": {veld: ids}})


def maak_router(pad, col, veld, tag, verplaatsen_verplicht, enkelvoud, is_lijst=False,
                *, doel_col, item=("apparaat", "apparaten")):
    """Dezelfde endpoints voor elke lijst. doel_col: wat ernaar verwijst (apparaten of contracten), in veld;
    item: hoe je dat noemt. Een apparaat heeft één categorie, maar kan in meerdere ruimtes staan (is_lijst).

    - hernoemen naar een bestaande naam = samenvoegen
    - verwijderen verplaatst eerst de apparaten (moveTo). Bij een ruimte is dat verplicht,
      bij een categorie mag het ook leeg (dan krijgen de apparaten geen categorie).
    """
    router = APIRouter(tags=[tag])
    een, meer = item

    def met_aantallen(label):
        # Gearchiveerde apparaten tellen mee in totalCount: die verhuizen ook als je een ruimte verwijdert
        label["assetCount"] = doel_col.count_documents({veld: label["_id"], "archivedAt": None})
        label["totalCount"] = doel_col.count_documents({veld: label["_id"]})
        return label

    @router.get(f"/{pad}", response_model=list[Label])
    def lijst():
        return [met_aantallen(label) for label in col.find().sort("order", 1)]

    @router.post(f"/{pad}", response_model=Label, status_code=201)
    def toevoegen(label: LabelWrite):
        if col.find_one({"name": label.name}, collation=NAAM_COLLATIE):
            raise HTTPException(status_code=409, detail=f"{enkelvoud} '{label.name}' bestaat al")
        doc = {"name": label.name, "order": volgende_order(col)}
        doc["_id"] = col.insert_one(doc).inserted_id
        return doc

    @router.patch(f"/{pad}/{{label_id}}", response_model=Label)
    def wijzigen(label_id: str, wijziging: LabelUpdate):
        oid = parse_object_id(label_id, "id")
        find_or_404(col, {"_id": oid}, f"{enkelvoud} niet gevonden")
        velden = wijziging.model_dump(exclude_unset=True)
        if not velden:
            raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")

        if "icon" in velden:
            col.update_one({"_id": oid}, {"$set": {"icon": velden["icon"]}})
        if "name" not in velden:
            return met_aantallen(col.find_one({"_id": oid}))

        # Bestaat de nieuwe naam al (een ander label)? Dan samenvoegen: dit label vervalt
        bestaand = col.find_one({"name": wijziging.name, "_id": {"$ne": oid}}, collation=NAAM_COLLATIE)
        if bestaand:
            vervang(doel_col, veld, is_lijst, oid, bestaand["_id"])
            col.delete_one({"_id": oid})
            return met_aantallen(bestaand)
        col.update_one({"_id": oid}, {"$set": {"name": wijziging.name}})
        return met_aantallen(col.find_one({"_id": oid}))

    @router.delete(f"/{pad}/{{label_id}}", status_code=204)
    def verwijderen(label_id: str, moveTo: str | None = None):
        oid = parse_object_id(label_id, "id")
        huidig = find_or_404(col, {"_id": oid}, f"{enkelvoud} niet gevonden")
        n = doel_col.count_documents({veld: oid})
        if is_lijst and n > 0 and not moveTo:
            # Apparaten die ook nog in een andere ruimte staan, hoeven niet te verhuizen:
            # alleen de apparaten die uitsluitend hier staan tellen mee.
            n = doel_col.count_documents({"$and": [{veld: oid}, {veld: {"$size": 1}}]})
            if n == 0:
                vervang(doel_col, veld, is_lijst, oid, None)

        if n > 0:
            if moveTo:
                doel_oid = parse_object_id(moveTo, "moveTo")
                if doel_oid == oid:
                    raise HTTPException(status_code=422, detail="Kies een andere bestemming")
                find_or_404(col, {"_id": doel_oid}, "Bestemming niet gevonden")
                nieuw = doel_oid
            elif verplaatsen_verplicht:
                raise HTTPException(
                    status_code=409,
                    detail=f"Er {'staat' if n == 1 else 'staan'} nog {n} {een if n == 1 else meer} "
                    f"in '{huidig['name']}'. Kies waar {'het' if n == 1 else 'ze'} heen moet{'' if n == 1 else 'en'}.",
                )
            else:
                nieuw = None
            vervang(doel_col, veld, is_lijst, oid, nieuw)

        col.delete_one({"_id": oid})

    return router
