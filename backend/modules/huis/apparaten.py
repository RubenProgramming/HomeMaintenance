from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from kern.helpers import find_or_404, parse_object_id
from kern.labels import label_id, label_ids
from modules.huis.gegevens import (
    apparaatbestanden,
    assets_col,
    categories_col,
    handleidingen,
    logfotos,
    logs_col,
    met_alles,
    rooms_col,
    tasks_col,
)
from modules.huis.modellen import Asset, AssetCreate, AssetUpdate

router = APIRouter(tags=["Apparaten"])


def _apparaat(asset_oid) -> dict:
    return met_alles([find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")])[0]


def _verwijzingen(velden: dict) -> dict:
    """De app stuurt namen. Een nieuwe ruimte of categorie komt meteen in de lijst (zie Instellingen)."""
    uit = dict(velden)
    if "locations" in uit:
        uit["roomIds"] = label_ids(rooms_col, uit.pop("locations"))
    if "category" in uit:
        uit["categoryId"] = label_id(categories_col, uit.pop("category"))
    return uit


@router.get("/assets", response_model=list[Asset])
def get_assets(include_archived: bool = False):
    query = {} if include_archived else {"archivedAt": None}
    return met_alles(list(assets_col.find(query)))

@router.get("/assets/{asset_id}", response_model=Asset)
def get_asset(asset_id: str):
    return _apparaat(parse_object_id(asset_id, "assetId"))


@router.post("/assets", response_model=Asset, status_code=201)
def create_asset(asset: AssetCreate):
    doc = {**_verwijzingen(asset.model_dump()), "location": asset.locations[0]}  # location: alleen voor het oude schema
    return _apparaat(assets_col.insert_one(doc).inserted_id)

@router.patch("/assets/{asset_id}", response_model=Asset)
def update_asset(asset_id: str, updates:AssetUpdate):
    asset_oid = parse_object_id(asset_id, "assetId")
    asset = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")

    if asset.get("archivedAt") is not None:
        raise HTTPException(status_code=409, detail="Apparaat is gearchiveerd, zet het eerst terug")
    
    changes = updates.model_dump(exclude_unset=True)

    if not changes:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")

    # specs vervangen we in zijn geheel (gewoon via $set hieronder): de app stuurt altijd de
    # volledige lijst mee. Zo kun je een specificatie ook weghalen of hernoemen.

    assets_col.update_one({"_id": asset_oid},{"$set": _verwijzingen(changes)})
    return _apparaat(asset_oid)
       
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

    return _apparaat(asset_oid)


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

    logfotos.alles_weg(*logs_col.distinct("_id", {"assetId": asset_oid}))
    logs_col.delete_many({"assetId": asset_oid})
    tasks_col.delete_many({"assetId": asset_oid})
    handleidingen.alles_weg(asset_oid)
    apparaatbestanden.alles_weg(asset_oid)
    assets_col.delete_one({"_id": asset_oid})
