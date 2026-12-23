from fastapi import APIRouter, HTTPException

from kern.database import NAAM_COLLATIE
from kern.helpers import find_or_404, parse_object_id
from kern.huishouden import EIGENAAR, VELD
from kern.modellen import Label, LabelUpdate, LabelWrite

# Ruimtes en categorieën werken bijna hetzelfde: een lijst met namen,
# en een apparaat verwijst ernaar met de naam (asset.locations / asset.category).
# Daarom maakt maak_router() voor allebei dezelfde endpoints. De categorieën van vaste lasten
# ook: daar verwijst een contract ernaar (contract.category).
# Verschil: een apparaat heeft één categorie, maar kan in meerdere ruimtes staan (een lijst).
#
# - hernoemen past ook de apparaten aan; hernoemen naar een bestaande naam = samenvoegen
# - verwijderen verplaatst eerst de apparaten (moveTo). Bij een ruimte is dat verplicht,
#   bij een categorie mag het ook leeg (dan krijgen de apparaten geen categorie).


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


def unieke_naam(col) -> None:
    """Een naam maar één keer per huishouden (of per persoon, als het persoonlijk is), zonder op
    hoofdletters te letten: "keuken" naast "Keuken" kan niet."""
    van = [(VELD, 1), (EIGENAAR, 1)] if col.persoonlijk else [(VELD, 1)]
    nieuw = col.ruw.create_index([*van, ("name", 1)], unique=True, collation=NAAM_COLLATIE)
    # Hiervoor was de naam uniek in de hele database, of in het hele huishouden
    for oud in ("name_1", f"{VELD}_1_name_1"):
        if oud != nieuw and oud in col.ruw.index_information():
            col.ruw.drop_index(oud)


def vul_eenmalig(col, namen):
    """Lege lijst? Dan vullen, zonder dubbele (hoofdletterongevoelig)."""
    if col.count_documents({}, limit=1) > 0:
        return
    gezien = {}
    for naam in namen:
        if naam and naam.strip() and naam.strip().lower() not in gezien:
            gezien[naam.strip().lower()] = naam.strip()
    if gezien:
        col.insert_many([{"name": n, "order": i} for i, n in enumerate(gezien.values())])


def zorg_voor_label(col, naam):
    """Nieuwe naam (bijv. vrij ingetypt bij een apparaat)? Dan komt hij in de lijst."""
    if not naam:
        return
    if col.find_one({"name": naam}, collation=NAAM_COLLATIE) is None:
        col.insert_one({"name": naam, "order": volgende_order(col)})


def volgende_order(col):
    laatste = col.find_one(sort=[("order", -1)])
    return (laatste["order"] + 1) if laatste else 0


# Na hernoemen/verplaatsen in een lijst: dubbele eruit (volgorde blijft) en de hoofdruimte
# (location = eerste uit de lijst, zie modellen.py) weer gelijk trekken.
HERSTEL_RUIMTES = [
    {"$set": {"locations": {"$reduce": {
        "input": "$locations",
        "initialValue": [],
        "in": {"$cond": [{"$in": ["$$this", "$$value"]}, "$$value", {"$concatArrays": ["$$value", ["$$this"]]}]},
    }}}},
    {"$set": {"location": {"$arrayElemAt": ["$locations", 0]}}},
]


def maak_router(pad, col, veld, tag, verplaatsen_verplicht, enkelvoud, is_lijst=False,
                *, doel_col, item=("apparaat", "apparaten")):
    """doel_col: wat naar de namen verwijst (apparaten of contracten); item: hoe je dat noemt."""
    router = APIRouter(tags=[tag])
    een, meer = item

    def vervang(oud, nieuw):
        """Alles met naam 'oud' krijgt 'nieuw' (None = weghalen)."""
        if not is_lijst:
            doel_col.update_many({veld: oud}, {"$set": {veld: nieuw}}, collation=NAAM_COLLATIE)
            return
        ids = [a["_id"] for a in doel_col.find({veld: oud}, {"_id": 1}, collation=NAAM_COLLATIE)]
        if not ids:
            return
        if nieuw is None:
            doel_col.update_many({"_id": {"$in": ids}}, {"$pull": {veld: oud}}, collation=NAAM_COLLATIE)
        else:
            doel_col.update_many(
                {"_id": {"$in": ids}}, {"$set": {f"{veld}.$[r]": nieuw}},
                array_filters=[{"r": oud}], collation=NAAM_COLLATIE,
            )
        doel_col.update_many({"_id": {"$in": ids}}, HERSTEL_RUIMTES)

    def aantal(naam, alleen_actief=False):
        # Standaard tellen gearchiveerde apparaten mee: die verhuizen bij hernoemen gewoon mee
        query = {veld: naam, "archivedAt": None} if alleen_actief else {veld: naam}
        return doel_col.count_documents(query, collation=NAAM_COLLATIE)

    def met_aantallen(label):
        label["assetCount"] = aantal(label["name"], alleen_actief=True)
        label["totalCount"] = aantal(label["name"])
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
        huidig = find_or_404(col, {"_id": oid}, f"{enkelvoud} niet gevonden")
        velden = wijziging.model_dump(exclude_unset=True)
        if not velden:
            raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")

        if "icon" in velden:
            col.update_one({"_id": oid}, {"$set": {"icon": velden["icon"]}})
        if "name" not in velden:
            return met_aantallen(col.find_one({"_id": oid}))

        # Bestaat de nieuwe naam al (een ander label)? Dan samenvoegen: dit label vervalt
        # en de apparaten krijgen de schrijfwijze van het bestaande label.
        bestaand = col.find_one({"name": wijziging.name, "_id": {"$ne": oid}}, collation=NAAM_COLLATIE)
        nieuw = bestaand["name"] if bestaand else wijziging.name

        # Apparaten verhuizen mee naar de nieuwe naam
        vervang(huidig["name"], nieuw)

        if bestaand:
            col.delete_one({"_id": oid})
            doel = bestaand
        else:
            col.update_one({"_id": oid}, {"$set": {"name": nieuw}})
            doel = col.find_one({"_id": oid})

        return met_aantallen(doel)

    @router.delete(f"/{pad}/{{label_id}}", status_code=204)
    def verwijderen(label_id: str, moveTo: str | None = None):
        oid = parse_object_id(label_id, "id")
        huidig = find_or_404(col, {"_id": oid}, f"{enkelvoud} niet gevonden")
        n = aantal(huidig["name"])
        if is_lijst and n > 0 and not moveTo:
            # Apparaten die ook nog in een andere ruimte staan, hoeven niet te verhuizen:
            # alleen de apparaten die uitsluitend hier staan tellen mee.
            n = doel_col.count_documents(
                {"$and": [{veld: huidig["name"]}, {veld: {"$size": 1}}]}, collation=NAAM_COLLATIE
            )
            if n == 0:
                vervang(huidig["name"], None)

        if n > 0:
            if moveTo:
                doel_oid = parse_object_id(moveTo, "moveTo")
                if doel_oid == oid:
                    raise HTTPException(status_code=422, detail="Kies een andere bestemming")
                doel = find_or_404(col, {"_id": doel_oid}, "Bestemming niet gevonden")
                nieuwe_waarde = doel["name"]
            elif verplaatsen_verplicht:
                raise HTTPException(
                    status_code=409,
                    detail=f"Er {'staat' if n == 1 else 'staan'} nog {n} {een if n == 1 else meer} "
                    f"in '{huidig['name']}'. Kies waar {'het' if n == 1 else 'ze'} heen moet{'' if n == 1 else 'en'}.",
                )
            else:
                nieuwe_waarde = None
            vervang(huidig["name"], nieuwe_waarde)

        col.delete_one({"_id": oid})

    return router
