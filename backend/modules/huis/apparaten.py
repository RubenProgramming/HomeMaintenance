from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from kern.bestanden import weg
from kern.helpers import find_or_404, parse_object_id
from kern.labels import zorg_voor_label
from modules.huis.bestanden import alles_van_apparaat_weg
from modules.huis.gegevens import (
    assets_col,
    categories_col,
    handleidingen,
    logs_col,
    rooms_col,
    tasks_col,
)
from modules.huis.modellen import Asset, AssetCreate, AssetUpdate

router = APIRouter(tags=["Apparaten"])

@router.get("/assets", response_model=list[Asset])
def get_assets(include_archived: bool = False):
    query = {} if include_archived else {"archivedAt": None}
    return list(assets_col.find(query))

@router.get("/assets/{asset_id}", response_model=Asset)
def get_asset(asset_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    return find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")


@router.post("/assets", response_model=Asset, status_code=201)
def create_asset(asset: AssetCreate):
    doc = asset.model_dump()
    # Nieuwe ruimte of categorie ingetypt? Dan komt die ook in de lijst (zie Instellingen)
    for ruimte in doc["locations"]:
        zorg_voor_label(rooms_col, ruimte)
    doc["location"] = doc["locations"][0]  # hoofdruimte, zie modellen.py
    zorg_voor_label(categories_col, doc["category"])
    result = assets_col.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc

@router.patch("/assets/{asset_id}", response_model=Asset)
def update_asset(asset_id: str, updates:AssetUpdate):
    asset_oid = parse_object_id(asset_id, "assetId")
    asset = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")

    if asset.get("archivedAt") is not None:
        raise HTTPException(status_code=409, detail="Apparaat is gearchiveerd, zet het eerst terug")
    
    changes = updates.model_dump(exclude_unset=True)

    if not changes:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")

    if "locations" in changes:
        for ruimte in changes["locations"]:
            zorg_voor_label(rooms_col, ruimte)
        changes["location"] = changes["locations"][0]  # hoofdruimte, zie modellen.py
    zorg_voor_label(categories_col, changes.get("category"))

    # specs vervangen we in zijn geheel (gewoon via $set hieronder): de app stuurt altijd de
    # volledige lijst mee. Zo kun je een specificatie ook weghalen of hernoemen.

    assets_col.update_one({"_id": asset_oid},{"$set": changes})
    return assets_col.find_one({"_id": asset_oid})
       
@router.delete("/assets/{asset_id}", status_code=204)
def archive_asset(asset_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    find_or_404(assets_col, {"_id": asset_oid, "archivedAt": None}, "Apparaat niet gevonden")

    now= datetime.now(timezone.utc)
    assets_col.update_one({"_id": asset_oid}, {"$set": {"archivedAt": now}})
    tasks_col.update_many({"assetId": asset_oid, "archivedAt": None}, 
                        {"$set": {"archivedAt": now}})

@router.post("/assets/{asset_id}/restore", response_model=Asset)
def restore_asset(asset_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    asset = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")

    if asset.get("archivedAt") is None:
        raise HTTPException(status_code=409, detail="Apparaat is niet gearchiveerd")
    
    archived_at = asset["archivedAt"]

    assets_col.update_one({"_id": asset_oid}, {"$set": {"archivedAt": None}})
    tasks_col.update_many({"assetId": asset_oid, "archivedAt": archived_at}, 
                        {"$set": {"archivedAt": None}})

    return assets_col.find_one({"_id": asset_oid})


# Definitief verwijderen: het apparaat met al zijn taken en logboekregels.
# Alleen voor een gearchiveerd apparaat (eerst archiveren, dan pas weggooien), zodat je
# niet per ongeluk iets kwijtraakt waar je nog mee werkt. Dit is niet terug te draaien.
@router.get("/assets/{asset_id}/omvang")
def omvang(asset_id: str):
    """Wat er verdwijnt bij definitief verwijderen, voor de bevestiging in de app."""
    asset_oid = parse_object_id(asset_id, "assetId")
    find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")
    return {
        "taken": tasks_col.count_documents({"assetId": asset_oid}),
        "logs": logs_col.count_documents({"assetId": asset_oid}),
    }

@router.delete("/assets/{asset_id}/definitief", status_code=204)
def definitief_verwijderen(asset_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    asset = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")

    if asset.get("archivedAt") is None:
        raise HTTPException(status_code=409, detail="Archiveer het apparaat eerst; daarna kun je het definitief verwijderen")

    logs_col.delete_many({"assetId": asset_oid})
    tasks_col.delete_many({"assetId": asset_oid})
    if asset.get("manual"):
        weg(handleidingen, asset["manual"]["fileId"])
    alles_van_apparaat_weg(asset_oid)  # bestanden en logfoto's
    assets_col.delete_one({"_id": asset_oid})
