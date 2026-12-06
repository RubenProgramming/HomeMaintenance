from datetime import datetime, timezone

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from database import assets_col, handleidingen, tasks_col
from handleiding import MAX_BYTES, MAX_SCAN_PAGINAS, haal_pdf, is_scan, lees_pdf, stel_voor, verwijder_bestand, zoek_deel
from helpers import find_or_404, parse_object_id
from models import Asset

# Eén handleiding (PDF) per apparaat:
# - uploaden of via een link laten ophalen
# - lezen in de app (GET geeft de PDF)
# - Claude onderhoudstaken, merk, model en specificaties laten voorstellen.
#   Er wordt dan niets opgeslagen behalve de voorstellen zelf; de app vraagt eerst wat je wilt overnemen.
router = APIRouter(tags=["Handleiding"])


def _apparaat(asset_id: str) -> dict:
    return find_or_404(assets_col, {"_id": parse_object_id(asset_id, "assetId"), "archivedAt": None}, "Apparaat niet gevonden")


@router.post("/assets/{asset_id}/handleiding", response_model=Asset)
def handleiding_toevoegen(
    asset_id: str,
    bestand: UploadFile | None = File(default=None),
    url: str | None = Form(default=None),
):
    """Een PDF uploaden (bestand) of laten ophalen (url). Vervangt een eerdere handleiding."""
    apparaat = _apparaat(asset_id)

    if bestand is not None:
        data = bestand.file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Dit bestand is groter dan 30 MB")
        naam = bestand.filename or "handleiding.pdf"
    elif url and url.strip():
        data, naam = haal_pdf(url.strip())
    else:
        raise HTTPException(status_code=422, detail="Kies een PDF of plak een link")

    paginas = lees_pdf(data)
    gescand = is_scan(paginas)
    taal, eerste, laatste = (None, 1, len(paginas)) if gescand else zoek_deel(paginas)

    file_id = handleidingen.upload_from_stream(naam, data, metadata={"assetId": apparaat["_id"], "contentType": "application/pdf"})
    handleiding = {
        "fileId": file_id,
        "filename": naam[:200],
        "size": len(data),
        "pages": len(paginas),
        "language": taal,
        "firstPage": eerste,
        "lastPage": laatste,
        "scanned": gescand,
        "uploadedAt": datetime.now(timezone.utc),
        "sourceUrl": url.strip() if bestand is None else None,
        "suggestions": None,
    }
    assets_col.update_one({"_id": apparaat["_id"]}, {"$set": {"manual": handleiding}})
    # Pas na het opslaan van de nieuwe de oude weggooien: gaat er iets mis, dan blijft de oude staan
    if apparaat.get("manual"):
        verwijder_bestand(apparaat["manual"]["fileId"])
    return assets_col.find_one({"_id": apparaat["_id"]})


@router.get("/assets/{asset_id}/handleiding")
def handleiding_lezen(asset_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    apparaat = find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")
    handleiding = apparaat.get("manual")
    if not handleiding:
        raise HTTPException(status_code=404, detail="Geen handleiding bij dit apparaat")
    stroom = handleidingen.open_download_stream(handleiding["fileId"])
    return StreamingResponse(
        iter(lambda: stroom.read(256 * 1024), b""),
        media_type="application/pdf",
        headers={
            "Content-Length": str(stroom.length),
            "Content-Disposition": 'inline; filename="handleiding.pdf"',
            # Elke nieuwe upload heeft een ander fileId, dus de browser mag hem bewaren
            "ETag": f'"{handleiding["fileId"]}"',
            "Cache-Control": "private, max-age=604800",
        },
    )


@router.delete("/assets/{asset_id}/handleiding", status_code=204)
def handleiding_verwijderen(asset_id: str):
    apparaat = _apparaat(asset_id)
    if not apparaat.get("manual"):
        raise HTTPException(status_code=404, detail="Geen handleiding bij dit apparaat")
    assets_col.update_one({"_id": apparaat["_id"]}, {"$set": {"manual": None}})
    verwijder_bestand(apparaat["manual"]["fileId"])
    # Taken houden hun paginanummer niet: dat hoort bij deze PDF
    tasks_col.update_many({"assetId": apparaat["_id"]}, {"$set": {"manualPage": None}})


@router.post("/assets/{asset_id}/handleiding/voorstellen")
def handleiding_voorstellen(asset_id: str, opnieuw: bool = False):
    """Onderhoud, merk, model en specificaties uit de handleiding (Claude).
    Bewaard: nog een keer opvragen kost niets, tenzij opnieuw=true."""
    apparaat = _apparaat(asset_id)
    handleiding = apparaat.get("manual")
    if not handleiding:
        raise HTTPException(status_code=404, detail="Voeg eerst een handleiding toe")
    if handleiding.get("suggestions") and not opnieuw:
        return handleiding["suggestions"]

    data = handleidingen.open_download_stream(handleiding["fileId"]).read()
    paginas = lees_pdf(data)
    pdf = None
    if handleiding.get("scanned"):
        if len(paginas) > MAX_SCAN_PAGINAS:
            raise HTTPException(status_code=422, detail=f"Deze handleiding is gescand en langer dan {MAX_SCAN_PAGINAS} pagina's; dat kan Claude niet in één keer lezen")
        pdf = data

    voorstellen = stel_voor(apparaat, paginas, (handleiding["firstPage"], handleiding["lastPage"]), pdf)
    # Alleen bewaren als dit nog dezelfde handleiding is (intussen vervangen? dan niet)
    assets_col.update_one(
        {"_id": apparaat["_id"], "manual.fileId": handleiding["fileId"]},
        {"$set": {"manual.suggestions": voorstellen}},
    )
    return voorstellen
