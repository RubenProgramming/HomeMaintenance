from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from gridfs.errors import NoFile

from database import assets_col, bestanden, logs_col
from handleiding import MAX_BYTES
from helpers import find_or_404, parse_object_id, soort_bestand
from models import Asset, BestandSoort, Log

router = APIRouter(tags=["Bestanden"])

# Bestanden bij een apparaat en foto's in het logboek. Alles staat in GridFS "bestanden",
# met metadata.assetId, zodat definitief verwijderen alles van een apparaat terugvindt.
# - Apparaat: typeplaatje, garantiebewijs, aankoopbon, ... (PDF of foto), in asset.files
# - Logregel: foto's van het afgeronde werk, als fileId's in log.attachments
# Opvragen gaat voor allebei via GET /bestanden/{fileId}.

MAX_PER_APPARAAT = 30
MAX_FOTOS_PER_LOG = 10


def _lees_upload(bestand: UploadFile) -> tuple[bytes, str]:
    data = bestand.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Dit bestand is groter dan 30 MB")
    return data, soort_bestand(data)


def _bewaar(bestand: UploadFile, data: bytes, soort: str, asset_oid, **extra):
    naam = (bestand.filename or "bestand")[:200]
    file_id = bestanden.upload_from_stream(naam, data, metadata={"assetId": asset_oid, "contentType": soort, **extra})
    return file_id, naam


def weg(file_id):
    """Bestand uit GridFS halen; al weg is ook goed."""
    try:
        bestanden.delete(file_id)
    except NoFile:
        pass


def alles_van_apparaat_weg(asset_oid):
    """Bij definitief verwijderen: alle bestanden en logfoto's van het apparaat."""
    for f in bestanden.find({"metadata.assetId": asset_oid}):
        weg(f._id)


def _actief_apparaat(asset_oid) -> dict:
    apparaat = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")
    if apparaat.get("archivedAt") is not None:
        raise HTTPException(status_code=409, detail="Apparaat is gearchiveerd, zet het eerst terug")
    return apparaat


# ---------- Bestanden bij een apparaat ----------

@router.post("/assets/{asset_id}/bestanden", response_model=Asset, status_code=201)
def bestand_toevoegen(
    asset_id: str,
    bestand: UploadFile = File(),
    soort: BestandSoort = Form(default="other"),
):
    asset_oid = parse_object_id(asset_id, "assetId")
    apparaat = _actief_apparaat(asset_oid)
    if len(apparaat.get("files", [])) >= MAX_PER_APPARAAT:
        raise HTTPException(status_code=422, detail=f"Maximaal {MAX_PER_APPARAAT} bestanden per apparaat")
    data, content_type = _lees_upload(bestand)
    file_id, naam = _bewaar(bestand, data, content_type, asset_oid)
    regel = {
        "fileId": file_id, "filename": naam, "contentType": content_type, "size": len(data),
        "kind": soort, "uploadedAt": datetime.now(timezone.utc),
    }
    assets_col.update_one({"_id": asset_oid}, {"$push": {"files": regel}})
    return assets_col.find_one({"_id": asset_oid})


@router.patch("/assets/{asset_id}/bestanden/{file_id}", response_model=Asset)
def bestand_wijzigen(asset_id: str, file_id: str, soort: BestandSoort = Form()):
    """Alleen de soort (typeplaatje, garantiebewijs, ...) is aan te passen."""
    asset_oid = parse_object_id(asset_id, "assetId")
    fid = parse_object_id(file_id, "fileId")
    _actief_apparaat(asset_oid)
    resultaat = assets_col.update_one({"_id": asset_oid, "files.fileId": fid}, {"$set": {"files.$.kind": soort}})
    if resultaat.matched_count == 0:
        raise HTTPException(status_code=404, detail="Bestand niet gevonden")
    return assets_col.find_one({"_id": asset_oid})


@router.delete("/assets/{asset_id}/bestanden/{file_id}", response_model=Asset)
def bestand_verwijderen(asset_id: str, file_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    fid = parse_object_id(file_id, "fileId")
    _actief_apparaat(asset_oid)
    resultaat = assets_col.update_one({"_id": asset_oid, "files.fileId": fid}, {"$pull": {"files": {"fileId": fid}}})
    if resultaat.matched_count == 0:
        raise HTTPException(status_code=404, detail="Bestand niet gevonden")
    weg(fid)
    return assets_col.find_one({"_id": asset_oid})


# ---------- Foto's bij een logregel ----------

@router.post("/logs/{log_id}/fotos", response_model=Log, status_code=201)
def foto_toevoegen(log_id: str, bestand: UploadFile = File()):
    """Foto bij afgerond werk. Komt na het afvinken of vastleggen (dan is er een logregel)."""
    log_oid = parse_object_id(log_id, "logId")
    log = find_or_404(logs_col, {"_id": log_oid}, "Logregel niet gevonden")
    if len(log.get("attachments", [])) >= MAX_FOTOS_PER_LOG:
        raise HTTPException(status_code=422, detail=f"Maximaal {MAX_FOTOS_PER_LOG} foto's per logregel")
    data, content_type = _lees_upload(bestand)
    if not content_type.startswith("image/"):
        raise HTTPException(status_code=422, detail="Kies een foto (JPG, PNG of WebP)")
    file_id, _ = _bewaar(bestand, data, content_type, log["assetId"], logId=log_oid)
    logs_col.update_one({"_id": log_oid}, {"$push": {"attachments": file_id}})
    return logs_col.find_one({"_id": log_oid})


@router.delete("/logs/{log_id}/fotos/{file_id}", response_model=Log)
def foto_verwijderen(log_id: str, file_id: str):
    log_oid = parse_object_id(log_id, "logId")
    fid = parse_object_id(file_id, "fileId")
    resultaat = logs_col.update_one({"_id": log_oid, "attachments": fid}, {"$pull": {"attachments": fid}})
    if resultaat.matched_count == 0:
        raise HTTPException(status_code=404, detail="Foto niet gevonden")
    weg(fid)
    return logs_col.find_one({"_id": log_oid})


# ---------- Opvragen ----------

@router.get("/bestanden/{file_id}")
def bestand_lezen(file_id: str):
    fid = parse_object_id(file_id, "fileId")
    try:
        stroom = bestanden.open_download_stream(fid)
    except NoFile:
        raise HTTPException(status_code=404, detail="Bestand niet gevonden")
    return StreamingResponse(
        iter(lambda: stroom.read(256 * 1024), b""),
        media_type=stroom.metadata["contentType"],
        headers={
            "Content-Length": str(stroom.length),
            # filename*: zo komen namen met é of spaties goed mee als je het bestand bewaart
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(stroom.filename)}",
            "ETag": f'"{fid}"',
            # Een bestand verandert nooit (een nieuw bestand krijgt een nieuw id)
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
