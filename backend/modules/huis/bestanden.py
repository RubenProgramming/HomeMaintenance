from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from kern.bestanden import lees_upload
from kern.helpers import find_or_404, parse_object_id
from modules.huis.gegevens import (
    apparaatbestanden,
    assets_col,
    logfotos,
    logs_col,
    met_alles,
    met_fotos,
)
from modules.huis.modellen import Asset, BestandSoort, Log

router = APIRouter(tags=["Bestanden"])

# Bestanden bij een apparaat en foto's in het logboek (kern/bestanden.py).
# - Apparaat: typeplaatje, garantiebewijs, aankoopbon, ... (PDF of foto), in asset.files
# - Logregel: foto's van het afgeronde werk, als fileId's in log.attachments
# Opvragen gaat voor allebei via GET /bestanden/{fileId}.

MAX_PER_APPARAAT = 30
MAX_FOTOS_PER_LOG = 10


def _actief_apparaat(asset_oid) -> dict:
    apparaat = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")
    if apparaat.get("archivedAt") is not None:
        raise HTTPException(status_code=409, detail="Apparaat is gearchiveerd, zet het eerst terug")
    return met_alles([apparaat])[0]


# ---------- Bestanden bij een apparaat ----------

@router.post("/assets/{asset_id}/bestanden", response_model=Asset, status_code=201)
def bestand_toevoegen(
    asset_id: str,
    bestand: UploadFile = File(),
    soort: BestandSoort = Form(default="other"),
):
    asset_oid = parse_object_id(asset_id, "assetId")
    if len(_actief_apparaat(asset_oid)["files"]) >= MAX_PER_APPARAAT:
        raise HTTPException(status_code=422, detail=f"Maximaal {MAX_PER_APPARAAT} bestanden per apparaat")
    data, content_type = lees_upload(bestand)
    apparaatbestanden.bewaar(asset_oid, bestand.filename or "bestand", data, content_type, kind=soort)
    return _actief_apparaat(asset_oid)


@router.patch("/assets/{asset_id}/bestanden/{file_id}", response_model=Asset)
def bestand_wijzigen(asset_id: str, file_id: str, soort: BestandSoort = Form()):
    """Alleen de soort (typeplaatje, garantiebewijs, ...) is aan te passen."""
    asset_oid = parse_object_id(asset_id, "assetId")
    fid = parse_object_id(file_id, "fileId")
    _actief_apparaat(asset_oid)
    if not apparaatbestanden.zet_soort(asset_oid, fid, soort):
        raise HTTPException(status_code=404, detail="Bestand niet gevonden")
    return _actief_apparaat(asset_oid)


@router.delete("/assets/{asset_id}/bestanden/{file_id}", response_model=Asset)
def bestand_verwijderen(asset_id: str, file_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    fid = parse_object_id(file_id, "fileId")
    _actief_apparaat(asset_oid)
    if not apparaatbestanden.vind(asset_oid, fid):
        raise HTTPException(status_code=404, detail="Bestand niet gevonden")
    apparaatbestanden.weg(fid)
    return _actief_apparaat(asset_oid)


# ---------- Foto's bij een logregel ----------

def _log(log_oid) -> dict:
    return met_fotos([find_or_404(logs_col, {"_id": log_oid}, "Logregel niet gevonden")])[0]


@router.post("/logs/{log_id}/fotos", response_model=Log, status_code=201)
def foto_toevoegen(log_id: str, bestand: UploadFile = File()):
    """Foto bij afgerond werk. Komt na het afvinken of vastleggen (dan is er een logregel)."""
    log_oid = parse_object_id(log_id, "logId")
    if len(_log(log_oid)["attachments"]) >= MAX_FOTOS_PER_LOG:
        raise HTTPException(status_code=422, detail=f"Maximaal {MAX_FOTOS_PER_LOG} foto's per logregel")
    data, content_type = lees_upload(bestand)
    if not content_type.startswith("image/"):
        raise HTTPException(status_code=422, detail="Kies een foto (JPG, PNG of WebP)")
    logfotos.bewaar(log_oid, bestand.filename or "foto", data, content_type, kind="photo")
    return _log(log_oid)


@router.delete("/logs/{log_id}/fotos/{file_id}", response_model=Log)
def foto_verwijderen(log_id: str, file_id: str):
    log_oid = parse_object_id(log_id, "logId")
    fid = parse_object_id(file_id, "fileId")
    if not logfotos.vind(log_oid, fid):
        raise HTTPException(status_code=404, detail="Foto niet gevonden")
    logfotos.weg(fid)
    return _log(log_oid)


# ---------- Opvragen ----------

@router.get("/bestanden/{file_id}")
def bestand_lezen(file_id: str):
    fid = parse_object_id(file_id, "fileId")
    bestand = apparaatbestanden.op_id(fid) or logfotos.op_id(fid)
    if not bestand:
        raise HTTPException(status_code=404, detail="Bestand niet gevonden")
    # Een bestand verandert nooit (een nieuw bestand krijgt een nieuw id)
    return apparaatbestanden.stuur(bestand, "private, max-age=31536000, immutable")
