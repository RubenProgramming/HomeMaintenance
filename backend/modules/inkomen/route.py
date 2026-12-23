from bson import ObjectId
from fastapi import APIRouter, File, HTTPException, Query, UploadFile

from kern.bestanden import lees_pdf_upload
from kern.claude import lees_pdf
from kern.datum import als_dag, als_datetime, vandaag
from kern.delen import alleen_eigenaar, deel_route, namens_eigenaar, van_iedereen
from kern.helpers import find_or_404, parse_object_id
from modules.aangifte.gegevens import tax_items_col, zonder_documenten
from modules.inkomen.arbeidscontract import lees_arbeidscontract
from modules.inkomen.gegevens import arbeidscontracten, jobs_col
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
    per_contract = {d["part"]: d for d in arbeidscontracten.van(baan["_id"])[baan["_id"]]}
    return {
        **baan,
        "terms": [{**t, "document": per_contract.get(t["id"])} for t in baan["terms"]],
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
    return {"id": str(ObjectId()), **contract.model_dump()}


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
    tax_items_col.delete_many({"_id": {"$in": zonder_documenten({"jobId": baan["_id"], "amount": None})}})
    tax_items_col.update_many({"jobId": baan["_id"]}, {"$set": {"jobId": None}})
    arbeidscontracten.alles_weg(baan["_id"])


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
    _index(baan, term_id)
    if len(baan["terms"]) == 1:
        raise HTTPException(status_code=422, detail="Dit is het enige contract. Verwijder dan de hele loondienst")
    if document := arbeidscontracten.een(baan["_id"], term_id):
        arbeidscontracten.weg(document["fileId"])
    return _bewaar_contracten(baan, [t for t in baan["terms"] if t["id"] != term_id])


# ---------- Document bij een contract (PDF) ----------

@router.post("/jobs/{job_id}/terms/{term_id}/document", response_model=Baan)
def document_toevoegen(job_id: str, term_id: str, bestand: UploadFile = File()):
    """PDF bij een contract bewaren. Vervangt een eerder document."""
    baan = _baan(job_id)
    _index(baan, term_id)
    data = lees_pdf_upload(bestand)
    paginas = len(lees_pdf(data))
    arbeidscontracten.vervang(baan["_id"], bestand.filename or "contract.pdf", data, "application/pdf", part=term_id, pages=paginas)
    return _verrijk(baan, vandaag().year)


@router.get("/jobs/{job_id}/terms/{term_id}/document")
def document_lezen(job_id: str, term_id: str):
    document = arbeidscontracten.een(_baan(job_id)["_id"], term_id)
    if not document:
        raise HTTPException(status_code=404, detail="Geen document bij dit contract")
    return arbeidscontracten.stuur(document)
