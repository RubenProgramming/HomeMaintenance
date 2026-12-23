from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse

from kern.bestanden import lees_pdf_upload, weg
from kern.claude import lees_pdf
from kern.database import documenten
from kern.datum import als_dag, als_datetime, vandaag
from kern.delen import alleen_eigenaar, deel_route, namens_eigenaar, van_iedereen
from kern.helpers import find_or_404, parse_object_id
from modules.aangifte.gegevens import tax_items_col
from modules.inkomen.arbeidscontract import lees_arbeidscontract
from modules.inkomen.gegevens import jobs_col
from modules.inkomen.modellen import (
    Baan,
    BaanUpdate,
    BaanWrite,
    InkomenJaar,
    LoonContractWrite,
)
from modules.inkomen.regels import (
    huidig_contract,
    jaaroverzicht,
    netto,
    per_maand,
    samen,
    tel_op,
    uit_dienst,
)
from modules.inkomen.zzp import bedrijven

router = APIRouter(tags=["Inkomen"], dependencies=[namens_eigenaar(job_id=jobs_col)])
deel_route(router, "jobs", jobs_col, "Loondienst niet gevonden")

# Loondienst: per werkgever de contracten met hun ingangsdatum, en de bonussen die je verwacht.
# De rekenregels (jaarloon, vakantiegeld, netto) staan in regels.py.


def _baan(job_id: str) -> dict:
    return find_or_404(jobs_col, {"_id": parse_object_id(job_id, "id")}, "Loondienst niet gevonden")


def _index(baan: dict, term_id: str) -> int:
    for i, t in enumerate(baan["terms"]):
        if t["id"] == term_id:
            return i
    raise HTTPException(status_code=404, detail="Contract niet gevonden")


def _controleer(contracten: list[dict]) -> list[dict]:
    """Regels over meerdere velden, en de contracten op ingangsdatum (oudste eerst)."""
    for t in contracten:
        if t.get("until") and als_dag(t["until"]) < als_dag(t["since"]):
            raise HTTPException(status_code=422, detail="De einddatum ligt vóór de ingangsdatum")
    if len({als_dag(t["since"]) for t in contracten}) < len(contracten):
        raise HTTPException(status_code=409, detail="Er is al een contract met deze ingangsdatum")
    return sorted(contracten, key=lambda t: als_dag(t["since"]))


def _verrijk(baan: dict, jaar: int) -> dict:
    return {
        **baan,
        "currentTermId": huidig_contract(baan, vandaag())["id"],
        "endDate": als_datetime(uit_dienst(baan)),
        "year": jaaroverzicht(baan, jaar),
        "actual": (tax_items_col.find_one({"year": jaar, "jobId": baan["_id"]}, {"amount": 1}) or {}).get("amount"),
    }


def _bewaar_contracten(baan: dict, contracten: list[dict]) -> dict:
    contracten = _controleer(contracten)
    jobs_col.update_one({"_id": baan["_id"]}, {"$set": {"terms": contracten}})
    return _verrijk({**baan, "terms": contracten}, vandaag().year)


def _nieuw(contract: LoonContractWrite) -> dict:
    return {"id": str(ObjectId()), **contract.model_dump(), "document": None}


@router.get("/income", response_model=InkomenJaar)
def inkomen(year: int = Query(ge=2000, le=2100)):
    """Alle banen met wat ze in dit jaar opleveren, het totaal, en een schatting van het netto.
    Een eigen onderneming (ZZP) staat er los naast: daar gaat geen loonheffing af."""
    nu = vandaag()
    per_persoon = [banen for _, banen in van_iedereen(lambda: [_verrijk(b, year) for b in jobs_col.find()])]
    banen = [b for van_een in per_persoon for b in van_een]
    # Lopende banen eerst, daarna op naam
    banen.sort(key=lambda b: (b["endDate"] is not None and als_dag(b["endDate"]) < nu, b["employer"].lower()))
    # De belasting gaat per persoon: twee lonen bij elkaar zou in een hogere schijf vallen
    totalen = [tel_op([b["year"] for b in van_een]) for van_een in per_persoon]
    return {
        "year": year, "month": samen([per_maand(van_een, nu) for van_een in per_persoon]), "jobs": banen,
        "businesses": bedrijven(year), "total": tel_op(totalen),
        "net": samen([netto(t, year) for t in totalen if t["gross"]]),
    }


@router.post("/jobs", response_model=Baan, status_code=201)
def baan_toevoegen(baan: BaanWrite):
    doc = baan.model_dump(exclude={"term"})
    doc.update({"terms": _controleer([_nieuw(baan.term)]), "bonuses": []})
    doc["_id"] = jobs_col.insert_one(doc).inserted_id
    return _verrijk(doc, vandaag().year)


@router.post("/jobs/lezen")
def contract_lezen(bestand: UploadFile = File()):
    """Claude leest een arbeidscontract en geeft de gegevens voor het formulier terug. Bewaart niets."""
    return lees_arbeidscontract(lees_pdf_upload(bestand))


@router.patch("/jobs/{job_id}", response_model=Baan)
def baan_wijzigen(job_id: str, wijziging: BaanUpdate):
    baan = _baan(job_id)
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    if "bonuses" in velden:
        velden["bonuses"].sort(key=lambda b: als_dag(b["date"]))
    jobs_col.update_one({"_id": baan["_id"]}, {"$set": velden})
    return _verrijk({**baan, **velden}, vandaag().year)


@router.delete("/jobs/{job_id}", status_code=204, dependencies=[alleen_eigenaar])
def baan_verwijderen(job_id: str):
    """Echt weg, met alle contracten en documenten. Uit dienst? Zet dan een einddatum op het contract."""
    baan = _baan(job_id)
    jobs_col.delete_one({"_id": baan["_id"]})
    # Een lege jaaropgave bij Aangifte gaat mee weg; ingevulde blijven, los van de loondienst
    tax_items_col.delete_many({"jobId": baan["_id"], "amount": None, "documents": []})
    tax_items_col.update_many({"jobId": baan["_id"]}, {"$set": {"jobId": None}})
    for t in baan["terms"]:
        if t.get("document"):
            weg(documenten, t["document"]["fileId"])


# ---------- Contracten ----------

@router.post("/jobs/{job_id}/terms", response_model=Baan, status_code=201)
def contract_toevoegen(job_id: str, contract: LoonContractWrite):
    """Nieuw contract of nieuw loon vanaf een datum. De eerdere contracten blijven bewaard."""
    baan = _baan(job_id)
    return _bewaar_contracten(baan, baan["terms"] + [_nieuw(contract)])


@router.put("/jobs/{job_id}/terms/{term_id}", response_model=Baan)
def contract_wijzigen(job_id: str, term_id: str, contract: LoonContractWrite):
    baan = _baan(job_id)
    i = _index(baan, term_id)
    contracten = list(baan["terms"])
    contracten[i] = {**contracten[i], **contract.model_dump()}
    return _bewaar_contracten(baan, contracten)


@router.delete("/jobs/{job_id}/terms/{term_id}", response_model=Baan)
def contract_verwijderen(job_id: str, term_id: str):
    baan = _baan(job_id)
    oud = baan["terms"][_index(baan, term_id)]
    if len(baan["terms"]) == 1:
        raise HTTPException(status_code=422, detail="Dit is het enige contract. Verwijder dan de hele loondienst")
    resultaat = _bewaar_contracten(baan, [t for t in baan["terms"] if t["id"] != term_id])
    if oud.get("document"):
        weg(documenten, oud["document"]["fileId"])
    return resultaat


# ---------- Document bij een contract (PDF) ----------

@router.post("/jobs/{job_id}/terms/{term_id}/document", response_model=Baan)
def document_toevoegen(job_id: str, term_id: str, bestand: UploadFile = File()):
    """PDF bij een contract bewaren. Vervangt een eerder document."""
    baan = _baan(job_id)
    i = _index(baan, term_id)
    data = lees_pdf_upload(bestand)
    paginas = len(lees_pdf(data))
    naam = (bestand.filename or "contract.pdf")[:200]
    file_id = documenten.upload_from_stream(naam, data, metadata={"jobId": baan["_id"], "contentType": "application/pdf"})
    document = {"fileId": file_id, "filename": naam, "size": len(data), "pages": paginas, "uploadedAt": datetime.now(timezone.utc)}
    contracten = list(baan["terms"])
    oud = contracten[i].get("document")
    contracten[i] = {**contracten[i], "document": document}
    resultaat = _bewaar_contracten(baan, contracten)
    # Pas na het opslaan van het nieuwe het oude weggooien
    if oud:
        weg(documenten, oud["fileId"])
    return resultaat


@router.get("/jobs/{job_id}/terms/{term_id}/document")
def document_lezen(job_id: str, term_id: str):
    baan = _baan(job_id)
    document = baan["terms"][_index(baan, term_id)].get("document")
    if not document:
        raise HTTPException(status_code=404, detail="Geen document bij dit contract")
    stroom = documenten.open_download_stream(document["fileId"])
    return StreamingResponse(
        iter(lambda: stroom.read(256 * 1024), b""),
        media_type="application/pdf",
        headers={
            "Content-Length": str(stroom.length),
            "Content-Disposition": 'inline; filename="contract.pdf"',
            "Cache-Control": "private, max-age=604800",
            "ETag": f'"{document["fileId"]}"',
        },
    )
