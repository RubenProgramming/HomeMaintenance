from datetime import datetime, timezone

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from kern.bestanden import lees_pdf_upload, weg
from kern.claude import lees_pdf
from kern.database import documenten
from kern.delen import (
    alleen_eigenaar,
    deel_route,
    namens_eigenaar,
    vind_zichtbaar,
    zichtbaar,
)
from kern.helpers import find_or_404, parse_object_id
from kern.labels import zorg_voor_label
from modules.lasten.gegevens import contract_categories_col, contracts_col
from modules.lasten.modellen import Contract, ContractUpdate, ContractWrite
from modules.lasten.polis import lees_polis
from modules.lasten.regels import lopend_filter, verrijk
from modules.vermogen.gegevens import accounts_col

router = APIRouter(tags=["Vaste lasten"], dependencies=[namens_eigenaar(contract_id=contracts_col)])
deel_route(router, "contracts", contracts_col, "Contract niet gevonden")

# Vaste lasten: contracten, verzekeringen en abonnementen. De rekeningen waarvan ze betaald
# worden staan in modules/vermogen. De rekenregels (bedrag per maand, einddatum, opzegdeadline) staan in regels.py.


# ---------- Contracten ----------

def controleer(doc: dict, rekening_was=None):
    """Regels die over meerdere velden gaan (Pydantic kijkt per veld). rekening_was: die er al bij stond, en
    mag blijven staan. Van je huisgenoot kan die intussen weer privé zijn."""
    if doc.get("renewal") in ("ends", "renews") and not doc.get("endDate"):
        raise HTTPException(status_code=422, detail="Vul een einddatum in (of kies 'per maand opzegbaar')")
    if doc.get("renewal") == "renews" and not (doc.get("renewEvery") and doc.get("renewUnit")):
        # Stilzwijgend verlengd zonder periode: meestal per jaar
        doc["renewEvery"], doc["renewUnit"] = 1, "years"
    if bool(doc.get("noticeEvery")) != bool(doc.get("noticeUnit")):
        raise HTTPException(status_code=422, detail="Opzegtermijn: vul aantal én eenheid in")
    if doc.get("accountId") and str(doc["accountId"]) != str(rekening_was):
        oid = parse_object_id(str(doc["accountId"]), "accountId")
        # Van de eigenaar van het contract, of een rekening die je huisgenoot deelt
        if not (accounts_col.find_one({"_id": oid}) or vind_zichtbaar(accounts_col, oid)):
            raise HTTPException(status_code=404, detail="Rekening niet gevonden")
        doc["accountId"] = oid
    elif doc.get("accountId"):
        doc["accountId"] = rekening_was
    # Bedragen op datum, oudste eerst: zo leest de geschiedenis van boven naar beneden
    if doc.get("prices"):
        doc["prices"] = sorted(doc["prices"], key=lambda p: p["since"])
    return doc


@router.get("/contracts", response_model=list[Contract])
def contracten(include_archived: bool = False):
    """Van jezelf, en wat je huisgenoot met je deelt."""
    query = {} if include_archived else lopend_filter()
    alle = zichtbaar(lambda: list(contracts_col.find(query)))
    return sorted((verrijk(c) for c in alle), key=lambda c: c["name"].lower())


@router.get("/contracts/{contract_id}", response_model=Contract)
def contract(contract_id: str):
    oid = parse_object_id(contract_id, "id")
    return verrijk(find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden"))


@router.post("/contracts", response_model=Contract, status_code=201)
def contract_toevoegen(contract: ContractWrite):
    doc = controleer(contract.model_dump())
    doc.update({"document": None, "archivedAt": None, "notified": []})
    zorg_voor_label(contract_categories_col, doc.get("category"))  # nieuw ingetypt: komt in de lijst
    doc["_id"] = contracts_col.insert_one(doc).inserted_id
    return verrijk(doc)


@router.patch("/contracts/{contract_id}", response_model=Contract)
def contract_wijzigen(contract_id: str, wijziging: ContractUpdate):
    oid = parse_object_id(contract_id, "id")
    huidig = find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden")
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    # Controleren op het geheel (bestaand + wijziging), alleen de wijziging opslaan
    geheel = controleer({**huidig, **velden}, huidig.get("accountId"))
    opslaan = {veld: geheel[veld] for veld in velden}
    if geheel.get("renewal") == "renews":
        opslaan["renewEvery"], opslaan["renewUnit"] = geheel["renewEvery"], geheel["renewUnit"]
    zorg_voor_label(contract_categories_col, opslaan.get("category"))
    contracts_col.update_one({"_id": oid}, {"$set": opslaan})
    return verrijk(contracts_col.find_one({"_id": oid}))


@router.delete("/contracts/{contract_id}", status_code=204)
def contract_beeindigen(contract_id: str, per: datetime | None = None):
    """Opgezegd of afgelopen, per een datum (zonder datum: nu).

    Tot die datum telt het contract gewoon mee (opgezegd per 1 januari = december betaal je nog),
    daarna niet meer. Het blijft bewaard, met de bedragen, voor het jaaroverzicht.
    Nog een keer beëindigen met een andere datum mag ook (de datum aanpassen).
    """
    oid = parse_object_id(contract_id, "id")
    find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden")
    if per is not None and per.tzinfo is None:
        per = per.replace(tzinfo=timezone.utc)
    contracts_col.update_one({"_id": oid}, {"$set": {"archivedAt": per or datetime.now(timezone.utc)}})


@router.post("/contracts/{contract_id}/restore", response_model=Contract)
def contract_terugzetten(contract_id: str):
    oid = parse_object_id(contract_id, "id")
    find_or_404(contracts_col, {"_id": oid, "archivedAt": {"$ne": None}}, "Geen beëindigd contract gevonden")
    contracts_col.update_one({"_id": oid}, {"$set": {"archivedAt": None}})
    return verrijk(contracts_col.find_one({"_id": oid}))


@router.delete("/contracts/{contract_id}/definitief", status_code=204, dependencies=[alleen_eigenaar])
def contract_verwijderen(contract_id: str):
    """Echt weg, met het document. Alleen voor een beëindigd contract (zoals bij apparaten)."""
    oid = parse_object_id(contract_id, "id")
    huidig = find_or_404(contracts_col, {"_id": oid, "archivedAt": {"$ne": None}}, "Beëindig het contract eerst")
    if huidig.get("document"):
        weg(documenten, huidig["document"]["fileId"])
    contracts_col.delete_one({"_id": oid})


# ---------- Document: polis of contract (PDF) ----------

@router.post("/contracts/lezen")
def polis_lezen(bestand: UploadFile = File()):
    """Claude leest een polis of contract en geeft de gegevens voor het formulier terug.
    Er wordt niets opgeslagen; dat gebeurt pas als je het contract opslaat."""
    return lees_polis(lees_pdf_upload(bestand))


@router.post("/contracts/{contract_id}/document", response_model=Contract)
def document_toevoegen(contract_id: str, bestand: UploadFile = File()):
    """PDF bij een contract bewaren. Vervangt een eerder document."""
    oid = parse_object_id(contract_id, "id")
    huidig = find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden")
    data = lees_pdf_upload(bestand)
    naam = (bestand.filename or "document.pdf")[:200]
    file_id = documenten.upload_from_stream(naam, data, metadata={"contractId": oid, "contentType": "application/pdf"})
    document = {
        "fileId": file_id,
        "filename": naam,
        "size": len(data),
        "pages": len(lees_pdf(data)),
        "uploadedAt": datetime.now(timezone.utc),
        "suggestions": None,
    }
    contracts_col.update_one({"_id": oid}, {"$set": {"document": document}})
    # Pas na het opslaan van het nieuwe het oude weggooien
    if huidig.get("document"):
        weg(documenten, huidig["document"]["fileId"])
    return verrijk(contracts_col.find_one({"_id": oid}))


@router.get("/contracts/{contract_id}/document")
def document_lezen(contract_id: str):
    oid = parse_object_id(contract_id, "id")
    document = (find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden").get("document")) or None
    if not document:
        raise HTTPException(status_code=404, detail="Geen document bij dit contract")
    stroom = documenten.open_download_stream(document["fileId"])
    return StreamingResponse(
        iter(lambda: stroom.read(256 * 1024), b""),
        media_type="application/pdf",
        headers={
            "Content-Length": str(stroom.length),
            "Content-Disposition": 'inline; filename="document.pdf"',
            "ETag": f'"{document["fileId"]}"',
            "Cache-Control": "private, max-age=604800",
        },
    )


@router.delete("/contracts/{contract_id}/document", response_model=Contract)
def document_verwijderen(contract_id: str):
    oid = parse_object_id(contract_id, "id")
    huidig = find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden")
    if not huidig.get("document"):
        raise HTTPException(status_code=404, detail="Geen document bij dit contract")
    contracts_col.update_one({"_id": oid}, {"$set": {"document": None}})
    weg(documenten, huidig["document"]["fileId"])
    return verrijk(contracts_col.find_one({"_id": oid}))


@router.post("/contracts/{contract_id}/document/lezen")
def document_uitlezen(contract_id: str, opnieuw: bool = False):
    """Claude leest het bewaarde document. Bewaard: nog een keer opvragen kost niets, tenzij opnieuw=true."""
    oid = parse_object_id(contract_id, "id")
    document = find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden").get("document")
    if not document:
        raise HTTPException(status_code=404, detail="Voeg eerst een document toe")
    if document.get("suggestions") and not opnieuw:
        return document["suggestions"]
    gegevens = lees_polis(documenten.open_download_stream(document["fileId"]).read())
    contracts_col.update_one({"_id": oid, "document.fileId": document["fileId"]}, {"$set": {"document.suggestions": gegevens}})
    return gegevens
