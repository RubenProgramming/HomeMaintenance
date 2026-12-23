from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from kern.bestanden import lees
from kern.claude import MAX_SCAN_PAGINAS, is_scan, lees_pdf
from kern.helpers import find_or_404, parse_object_id
from modules.huis.gegevens import assets_col, handleidingen, met_alles, tasks_col
from modules.huis.handleiding import haal_pdf, stel_voor, zoek_deel
from modules.huis.modellen import Asset

# Eén handleiding (PDF) per apparaat:
# - uploaden of via een link laten ophalen
# - lezen in de app (GET geeft de PDF)
# - Claude onderhoudstaken, merk, model en specificaties laten voorstellen.
#   Er wordt dan niets opgeslagen behalve de voorstellen zelf; de app vraagt eerst wat je wilt overnemen.
router = APIRouter(tags=["Handleiding"])


def _apparaat(asset_id: str) -> dict:
    zoek = {"_id": parse_object_id(asset_id, "assetId"), "archivedAt": None}
    return met_alles([find_or_404(assets_col, zoek, "Apparaat niet gevonden")])[0]


@router.post("/assets/{asset_id}/handleiding", response_model=Asset)
def handleiding_toevoegen(
    asset_id: str,
    bestand: UploadFile | None = File(default=None),
    url: str | None = Form(default=None),
):
    """Een PDF uploaden (bestand) of laten ophalen (url). Vervangt een eerdere handleiding."""
    apparaat = _apparaat(asset_id)

    if bestand is not None:
        data = lees(bestand)
        naam = bestand.filename or "handleiding.pdf"
    elif url and url.strip():
        data, naam = haal_pdf(url.strip())
    else:
        raise HTTPException(status_code=422, detail="Kies een PDF of plak een link")

    paginas = lees_pdf(data)
    gescand = is_scan(paginas)
    taal, eerste, laatste = (None, 1, len(paginas)) if gescand else zoek_deel(paginas)

    handleidingen.vervang(apparaat["_id"], naam, data, "application/pdf", kind="manual", pages=len(paginas), details={
        "language": taal,
        "firstPage": eerste,
        "lastPage": laatste,
        "scanned": gescand,
        "sourceUrl": url.strip() if bestand is None else None,
    })
    return _apparaat(asset_id)


@router.get("/assets/{asset_id}/handleiding")
def handleiding_lezen(asset_id: str):
    asset_oid = parse_object_id(asset_id, "assetId")
    find_or_404(assets_col, {"_id": asset_oid}, "Apparaat niet gevonden")  # ook van een gearchiveerd apparaat
    handleiding = handleidingen.een(asset_oid)
    if not handleiding:
        raise HTTPException(status_code=404, detail="Geen handleiding bij dit apparaat")
    return handleidingen.stuur(handleiding)


@router.delete("/assets/{asset_id}/handleiding", status_code=204)
def handleiding_verwijderen(asset_id: str):
    apparaat = _apparaat(asset_id)
    if not apparaat["manual"]:
        raise HTTPException(status_code=404, detail="Geen handleiding bij dit apparaat")
    handleidingen.weg(apparaat["manual"]["fileId"])
    # Taken houden hun paginanummer niet: dat hoort bij deze PDF
    tasks_col.update_many({"assetId": apparaat["_id"]}, {"$set": {"manualPage": None}})


@router.post("/assets/{asset_id}/handleiding/voorstellen")
def handleiding_voorstellen(asset_id: str, opnieuw: bool = False):
    """Onderhoud, merk, model en specificaties uit de handleiding (Claude).
    Bewaard: nog een keer opvragen kost niets, tenzij opnieuw=true."""
    apparaat = _apparaat(asset_id)
    handleiding = apparaat["manual"]
    if not handleiding:
        raise HTTPException(status_code=404, detail="Voeg eerst een handleiding toe")
    if handleiding.get("suggestions") and not opnieuw:
        return handleiding["suggestions"]

    data = handleidingen.lees(handleiding["fileId"])
    paginas = lees_pdf(data)
    pdf = None
    if handleiding.get("scanned"):
        if len(paginas) > MAX_SCAN_PAGINAS:
            raise HTTPException(status_code=422, detail=f"Deze handleiding is gescand en langer dan {MAX_SCAN_PAGINAS} pagina's; dat kan Claude niet in één keer lezen")
        pdf = data

    voorstellen = stel_voor(apparaat, paginas, (handleiding["firstPage"], handleiding["lastPage"]), pdf)
    handleidingen.onthoud_gelezen(handleiding["fileId"], voorstellen)  # intussen vervangen? dan gebeurt er niets
    return voorstellen
