from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from gridfs.errors import NoFile

from belasting import zet_klaar
from database import documenten, tax_items_col
from handleiding import MAX_BYTES, lees_pdf
from helpers import find_or_404, parse_object_id
from lasten import vandaag
from models import TaxItem, TaxItemUpdate, TaxItemWrite

router = APIRouter(tags=["Belasting"])

# Belasting: per belastingjaar de stukken die je nodig hebt voor de aangifte (jaaropgave
# pensioen, giften, zorgkosten, ...). Een post kan verwacht zijn (nog niet binnen), binnen,
# of dit jaar niet nodig. Terugkerende posten staan volgend jaar vanzelf klaar (belasting.py).

# Wat je kunt bewaren: PDF, of een foto/schermafbeelding (herkend aan de eerste bytes)
SOORTEN_BESTAND = [
    (b"%PDF", "application/pdf"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
]


def _soort_bestand(data: bytes) -> str:
    for begin, soort in SOORTEN_BESTAND:
        if data.startswith(begin):
            return soort
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    raise HTTPException(status_code=422, detail="Kies een PDF of een foto (JPG, PNG of WebP)")


def _weg(file_id):
    try:
        documenten.delete(file_id)
    except NoFile:
        pass


def _post(oid) -> dict:
    return find_or_404(tax_items_col, {"_id": oid}, "Post niet gevonden")


def jaren() -> list[int]:
    nu = vandaag().year
    return sorted(set(tax_items_col.distinct("year")) | {nu, nu - 1}, reverse=True)


@router.get("/tax/years", response_model=list[int])
def belastingjaren():
    """Jaren met posten, plus altijd dit jaar en vorig jaar (nieuwste eerst)."""
    return jaren()


@router.get("/tax/items", response_model=list[TaxItem])
def posten(year: int):
    zet_klaar(year, vandaag().year)
    return list(tax_items_col.find({"year": year}).sort([("kind", 1), ("title", 1)]))


@router.post("/tax/items", response_model=TaxItem, status_code=201)
def post_toevoegen(post: TaxItemWrite):
    doc = post.model_dump()
    doc.update({"documents": [], "sourceId": None})
    doc["_id"] = tax_items_col.insert_one(doc).inserted_id
    return doc


@router.patch("/tax/items/{item_id}", response_model=TaxItem)
def post_wijzigen(item_id: str, wijziging: TaxItemUpdate):
    oid = parse_object_id(item_id, "id")
    _post(oid)
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    tax_items_col.update_one({"_id": oid}, {"$set": velden})
    return _post(oid)


@router.delete("/tax/items/{item_id}", status_code=204)
def post_verwijderen(item_id: str):
    """Weg, met de documenten. Kwam hij van vorig jaar, dan komt hij ook niet meer terug
    (anders zet zet_klaar hem meteen opnieuw klaar). Alleen dit jaar overslaan: status skipped."""
    oid = parse_object_id(item_id, "id")
    huidig = _post(oid)
    if huidig.get("sourceId"):
        tax_items_col.update_one({"_id": huidig["sourceId"]}, {"$set": {"recurring": False}})
    tax_items_col.delete_one({"_id": oid})
    for document in huidig.get("documents", []):
        _weg(document["fileId"])


# ---------- Documenten (PDF of foto), meerdere per post ----------

@router.post("/tax/items/{item_id}/documents", response_model=TaxItem)
def document_toevoegen(item_id: str, bestand: UploadFile = File()):
    """Bewaart het bestand. Een verwachte post is daarmee binnen."""
    oid = parse_object_id(item_id, "id")
    huidig = _post(oid)
    if len(huidig.get("documents", [])) >= 20:
        raise HTTPException(status_code=422, detail="Maximaal 20 documenten per post")
    data = bestand.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Dit bestand is groter dan 30 MB")
    soort = _soort_bestand(data)
    naam = (bestand.filename or "document")[:200]
    pages = len(lees_pdf(data)) if soort == "application/pdf" else None
    file_id = documenten.upload_from_stream(naam, data, metadata={"taxItemId": oid, "contentType": soort})
    document = {
        "fileId": file_id, "filename": naam, "contentType": soort, "size": len(data),
        "pages": pages, "uploadedAt": datetime.now(timezone.utc),
    }
    wijziging = {"$push": {"documents": document}}
    if huidig["status"] == "expected":
        wijziging["$set"] = {"status": "received"}
    tax_items_col.update_one({"_id": oid}, wijziging)
    return _post(oid)


def _document(oid, file_id: str) -> dict:
    fid = parse_object_id(file_id, "fileId")
    for document in _post(oid).get("documents", []):
        if document["fileId"] == fid:
            return document
    raise HTTPException(status_code=404, detail="Document niet gevonden")


@router.get("/tax/items/{item_id}/documents/{file_id}")
def document_lezen(item_id: str, file_id: str):
    document = _document(parse_object_id(item_id, "id"), file_id)
    stroom = documenten.open_download_stream(document["fileId"])
    return StreamingResponse(
        iter(lambda: stroom.read(256 * 1024), b""),
        media_type=document["contentType"],
        headers={
            "Content-Length": str(stroom.length),
            # filename*: zo komen namen met é of spaties goed mee als je het bestand bewaart
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(document['filename'])}",
            "ETag": f'"{document["fileId"]}"',
            "Cache-Control": "private, max-age=604800",
        },
    )


@router.delete("/tax/items/{item_id}/documents/{file_id}", response_model=TaxItem)
def document_verwijderen(item_id: str, file_id: str):
    oid = parse_object_id(item_id, "id")
    document = _document(oid, file_id)
    tax_items_col.update_one({"_id": oid}, {"$pull": {"documents": {"fileId": document["fileId"]}}})
    _weg(document["fileId"])
    return _post(oid)
