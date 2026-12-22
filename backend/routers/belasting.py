import csv
import io
import re
import tempfile
import zipfile
from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from gridfs.errors import NoFile

from belasting import koppel_banen, koppel_bedrijven, koppel_contracten, met_verwachting, schuif_door, zet_klaar, zzp_status, zzp_winst
from database import businesses_col, contracts_col, documenten, jobs_col, tax_items_col
from handleiding import MAX_BYTES, lees_pdf
from helpers import find_or_404, parse_object_id, soort_bestand
from lasten import vandaag
from models import TaxItem, TaxItemUpdate, TaxItemWrite
from stukken import lees_stuk
from vermogen import koppel_posten, post_gewijzigd

router = APIRouter(tags=["Belasting"])

# Belasting: per belastingjaar de stukken die je nodig hebt voor de aangifte (jaaropgave
# pensioen, giften, zorgkosten, ...). Een post kan verwacht zijn (nog niet binnen), binnen,
# of dit jaar niet nodig. Terugkerende posten staan volgend jaar vanzelf klaar (belasting.py).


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
    koppel_contracten(year, vandaag().year)
    koppel_banen(year, vandaag().year)
    koppel_bedrijven(year, vandaag().year)
    schuif_door(year)
    return met_verwachting(list(tax_items_col.find({"year": year}).sort([("kind", 1), ("title", 1)])))


@router.post("/tax/items", response_model=TaxItem, status_code=201)
def post_toevoegen(post: TaxItemWrite):
    doc = post.model_dump()
    doc.update({"documents": [], "sourceId": None})
    if (winst := zzp_winst(doc)) is not None:
        doc["amount"] = winst
    if status := zzp_status(doc):
        doc["status"] = status
    doc["_id"] = tax_items_col.insert_one(doc).inserted_id
    if doc["kind"] == "bank":
        koppel_posten()  # hoort bij een rekening in Vermogen
    return _post(doc["_id"])


@router.patch("/tax/items/{item_id}", response_model=TaxItem)
def post_wijzigen(item_id: str, wijziging: TaxItemUpdate):
    oid = parse_object_id(item_id, "id")
    huidig = _post(oid)
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    for veld in ("box3", "gift", "wage", "business"):
        # Een sub-object vervangt het oude helemaal, dus met de standaardwaarden erin
        if velden.get(veld) is not None:
            velden[veld] = getattr(wijziging, veld).model_dump()
    if huidig.get("linked") and "amount" in velden:
        # Uit Vaste lasten: een eigen bedrag (van de jaaropgave) gaat voor; leeg = weer het berekende
        berekend = huidig.get("calculatedAmount")
        if velden["amount"] is None:
            velden["amount"] = berekend
        velden["amountOverride"] = velden["amount"] != berekend
    if huidig.get("businessId") and velden.get("business"):
        # Van je onderneming bij Inkomen: eigen cijfers gaan voor; leeg = weer wat er is opgeteld
        berekend = huidig.get("calculatedBusiness") or {"revenue": None, "costs": None}
        for veld, bedrag in berekend.items():
            if velden["business"][veld] is None:
                velden["business"][veld] = bedrag
        velden["amountOverride"] = any(velden["business"][veld] != bedrag for veld, bedrag in berekend.items())
    nieuw = {**huidig, **velden}
    if nieuw.get("kind") == "income" and nieuw.get("income") == "business":
        velden["amount"] = zzp_winst(nieuw)  # ZZP: de winst volgt uit omzet en kosten (leeg = leeg)
    if status := zzp_status({**huidig, **velden}):
        velden["status"] = status  # ZZP: binnen als alles er is
    tax_items_col.update_one({"_id": oid}, {"$set": velden})
    post_gewijzigd(_post(oid))
    return _post(oid)


@router.delete("/tax/items/{item_id}", status_code=204)
def post_verwijderen(item_id: str):
    """Weg, met de documenten. Kwam hij van vorig jaar of uit Vaste lasten, dan komt hij ook niet
    meer terug (anders zet de backend hem meteen opnieuw klaar). Alleen dit jaar overslaan: status skipped."""
    oid = parse_object_id(item_id, "id")
    huidig = _post(oid)
    if huidig.get("sourceId"):
        tax_items_col.update_one({"_id": huidig["sourceId"]}, {"$set": {"recurring": False}})
    if huidig.get("linked"):
        # Uit Vaste lasten: anders komt hij meteen terug. Het contract telt dan niet meer mee.
        contracts_col.update_one({"_id": huidig["contractId"]}, {"$set": {"taxKind": None}})
    if huidig.get("jobId"):
        # Van je loondienst: alleen dit jaar niet
        jobs_col.update_one({"_id": huidig["jobId"]}, {"$addToSet": {"taxSkip": huidig["year"]}})
    if huidig.get("businessId"):
        # Van je eigen onderneming: ook alleen dit jaar niet
        businesses_col.update_one({"_id": huidig["businessId"]}, {"$addToSet": {"taxSkip": huidig["year"]}})
    tax_items_col.delete_one({"_id": oid})
    for document in huidig.get("documents", []):
        _weg(document["fileId"])


# ---------- Documenten (PDF of foto), meerdere per post ----------

@router.post("/tax/items/{item_id}/documents", response_model=TaxItem)
def document_toevoegen(item_id: str, bestand: UploadFile = File()):
    """Bewaart het bestand. Een verwachte post is daarmee binnen (behalve een eigen onderneming:
    die is pas binnen als alle cijfers en stukken er zijn)."""
    oid = parse_object_id(item_id, "id")
    huidig = _post(oid)
    if len(huidig.get("documents", [])) >= 20:
        raise HTTPException(status_code=422, detail="Maximaal 20 documenten per post")
    data, soort = _lees_upload(bestand)
    naam = (bestand.filename or "document")[:200]
    pages = len(lees_pdf(data)) if soort == "application/pdf" else None
    file_id = documenten.upload_from_stream(naam, data, metadata={"taxItemId": oid, "contentType": soort})
    document = {
        "fileId": file_id, "filename": naam, "contentType": soort, "size": len(data),
        "pages": pages, "uploadedAt": datetime.now(timezone.utc),
    }
    wijziging = {"$push": {"documents": document}}
    if huidig["status"] == "expected" and zzp_status(huidig) is None:
        wijziging["$set"] = {"status": "received"}
    tax_items_col.update_one({"_id": oid}, wijziging)
    return _post(oid)


def _lees_upload(bestand: UploadFile) -> tuple[bytes, str]:
    data = bestand.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Dit bestand is groter dan 30 MB")
    return data, soort_bestand(data)


@router.post("/tax/lezen")
def stuk_lezen(bestand: UploadFile = File()):
    """Claude leest een jaaropgave, kwitantie of rekening en geeft de gegevens voor het formulier
    terug. Er wordt niets opgeslagen; dat gebeurt pas als je de post opslaat."""
    return lees_stuk(*_lees_upload(bestand))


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


@router.post("/tax/items/{item_id}/documents/{file_id}/lezen")
def document_uitlezen(item_id: str, file_id: str, opnieuw: bool = False):
    """Claude leest een bewaard document. Het antwoord wordt bewaard: nog een keer opvragen kost
    niets, tenzij opnieuw=true."""
    oid = parse_object_id(item_id, "id")
    document = _document(oid, file_id)
    if document.get("suggestions") and not opnieuw:
        return document["suggestions"]
    gegevens = lees_stuk(documenten.open_download_stream(document["fileId"]).read(), document["contentType"])
    tax_items_col.update_one(
        {"_id": oid, "documents.fileId": document["fileId"]}, {"$set": {"documents.$.suggestions": gegevens}}
    )
    return gegevens


# ---------- Alles van een jaar downloaden (ZIP) ----------

SOORT_MAPPEN = {
    "income": "Inkomen", "pension": "Pensioen en lijfrente", "gift": "Giften", "care": "Zorgkosten",
    "home": "Woning", "bank": "Bezit en schulden", "other": "Overig",
}
BOX3_TEKST = {"bank": "bankrekening", "investment": "beleggingen", "other": "ander bezit", "debt": "schuld"}
AKTE_TEKST = {"notarial": "notarieel", "private": "onderhands"}
INKOMEN_TEKST = {"salary": "loon", "business": "onderneming (ZZP)"}
ZZP_VORM_TEKST = {"enterprise": "winst uit onderneming", "other": "overige werkzaamheden"}
JA_NEE = {True: "ja", False: "nee"}


def _euro(centen) -> str:
    return f"{centen / 100:.2f}".replace(".", ",") if centen is not None else ""
STATUS_TEKST = {"expected": "verwacht", "received": "binnen", "skipped": "niet nodig"}


def _bestandsnaam(tekst: str) -> str:
    """Veilig als naam in een ZIP (Windows en Mac): geen / \\ : * ? " < > |"""
    veilig = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", tekst)
    return re.sub(r"\s+", " ", veilig).strip(" .")[:120] or "document"


@router.get("/tax/years/{year}/zip")
def jaar_downloaden(year: int):
    """Alle documenten van een belastingjaar: per soort een map, plus overzicht.csv
    (opent in Excel) met elke post, het bedrag en welke bestanden erbij horen."""
    zet_klaar(year, vandaag().year)
    koppel_contracten(year, vandaag().year)
    koppel_banen(year, vandaag().year)
    koppel_bedrijven(year, vandaag().year)
    schuif_door(year)
    posten = list(tax_items_col.find({"year": year}).sort([("kind", 1), ("title", 1)]))

    # Tijdelijk bestand (tot 20 MB in het geheugen, daarboven op schijf), daarna in stukjes
    # versturen: zo past ook een groot jaar (Cloud Run weigert antwoorden boven 32 MB in één keer).
    uit = tempfile.SpooledTemporaryFile(max_size=20 * 1024 * 1024)
    regels = io.StringIO()
    schrijver = csv.writer(regels, delimiter=";")  # puntkomma: Nederlandse Excel
    schrijver.writerow([
        "Soort", "Wat", "Van", "Bedrag (box 3: stand 1 januari; ZZP: winst)", "Datum", "Status", "Notities", "Bestanden",
        "Box 3 type", "Rekeningnummer", "Stand 31 december", "Dividendbelasting NL", "Buitenlandse bronbelasting",
        "Dividend", "Rente", "Stortingen", "Opnames",
        "Periodiek", "ANBI", "RSIN", "Akte", "Transactienummer", "Akte vanaf", "Looptijd (jaar)",
        "Inkomen type", "Ingehouden loonheffing", "Loonheffingskorting", "Verrekende arbeidskorting", "Omzet (zonder btw)", "Kosten (zonder btw)",
        "Opgave als", "KvK-nummer", "KOR",
    ])
    gebruikt = set()
    with zipfile.ZipFile(uit, "w") as zf:
        for post in posten:
            map_ = f"{list(SOORT_MAPPEN).index(post['kind']) + 1} {SOORT_MAPPEN[post['kind']]}"
            namen = []
            for document in post.get("documents", []):
                # Titel ingekort, bestandsnaam heel (dan blijft .pdf of .jpg er altijd aan)
                naam = f"{_bestandsnaam(post['title'])[:60]} - {_bestandsnaam(document['filename'])}"
                stam, punt, ext = naam.rpartition(".")
                pad, n = f"{map_}/{naam}", 2
                while pad.lower() in gebruikt:  # zelfde naam twee keer: nummer erachter
                    pad, n = f"{map_}/{stam or naam} ({n}){punt}{ext if stam else ''}", n + 1
                gebruikt.add(pad.lower())
                try:
                    data = documenten.open_download_stream(document["fileId"]).read()
                except NoFile:
                    continue
                # PDF en foto's zijn al gecomprimeerd: alleen opslaan, dat is sneller
                zf.writestr(pad, data, compress_type=zipfile.ZIP_STORED)
                namen.append(pad)
            datum = post.get("date")
            b3 = post.get("box3") or {}
            gift = post.get("gift") or {}
            box3 = post["kind"] == "bank"
            inkomen = post["kind"] == "income"
            loon = post.get("wage") or {}
            zzp = post.get("business") or {}
            schrijver.writerow([
                SOORT_MAPPEN[post["kind"]], post["title"], post.get("counterparty") or "", _euro(post.get("amount")),
                datum.strftime("%d-%m-%Y") if datum else "", STATUS_TEKST[post["status"]],
                (post.get("notes") or "").replace("\n", " "), ", ".join(namen),
                BOX3_TEKST[post.get("asset") or "bank"] if box3 else "", b3.get("accountNumber") or "",
                *(_euro(b3.get(v)) for v in ("endValue", "dividendTaxNl", "foreignTax", "dividends", "interest", "deposits", "withdrawals")),
                "ja" if post.get("periodic") else "",
                JA_NEE.get(gift.get("anbi"), ""), gift.get("rsin") or "",
                AKTE_TEKST.get(gift.get("deed"), ""), gift.get("deedNumber") or "",
                gift["deedStart"].strftime("%d-%m-%Y") if gift.get("deedStart") else "", gift.get("deedYears") or "",
                INKOMEN_TEKST[post.get("income") or "salary"] if inkomen else "",
                _euro(loon.get("wageTax")), JA_NEE.get(loon.get("taxCredit"), ""), _euro(loon.get("laborCredit")),
                _euro(zzp.get("revenue")), _euro(zzp.get("costs")), ZZP_VORM_TEKST.get(zzp.get("form"), ""),
                zzp.get("kvk") or "", "ja" if zzp.get("kor") else "",
            ])
        # BOM vooraan: dan herkent Excel de é en ë goed
        zf.writestr("overzicht.csv", "\ufeff" + regels.getvalue(), compress_type=zipfile.ZIP_DEFLATED)
    uit.seek(0)
    return StreamingResponse(
        iter(lambda: uit.read(256 * 1024), b""),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="belasting-{year}.zip"'},
    )
