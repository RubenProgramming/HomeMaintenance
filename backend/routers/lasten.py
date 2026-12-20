from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from database import accounts_col, contracts_col, NAAM_COLLATIE
from handleiding import verwijder_bestand
from helpers import find_or_404, parse_object_id
from lasten import verrijk
from models import Account, AccountUpdate, AccountWrite, Contract, ContractUpdate, ContractWrite

router = APIRouter(tags=["Vaste lasten"])

# Vaste lasten: contracten, verzekeringen en abonnementen, en de rekeningen waarvan ze
# betaald worden. De rekenregels (bedrag per maand, einddatum, opzegdeadline) staan in lasten.py.


# ---------- Rekeningen ----------

def met_aantal(rekening: dict) -> dict:
    rekening["contractCount"] = contracts_col.count_documents({"accountId": rekening["_id"], "archivedAt": None})
    return rekening


@router.get("/accounts", response_model=list[Account])
def rekeningen():
    return [met_aantal(r) for r in accounts_col.find().sort("order", 1)]


@router.post("/accounts", response_model=Account, status_code=201)
def rekening_toevoegen(rekening: AccountWrite):
    if accounts_col.find_one({"name": rekening.name}, collation=NAAM_COLLATIE):
        raise HTTPException(status_code=409, detail=f"Rekening '{rekening.name}' bestaat al")
    laatste = accounts_col.find_one(sort=[("order", -1)])
    doc = {**rekening.model_dump(), "order": (laatste["order"] + 1) if laatste else 0}
    doc["_id"] = accounts_col.insert_one(doc).inserted_id
    return met_aantal(doc)


@router.patch("/accounts/{account_id}", response_model=Account)
def rekening_wijzigen(account_id: str, wijziging: AccountUpdate):
    oid = parse_object_id(account_id, "id")
    find_or_404(accounts_col, {"_id": oid}, "Rekening niet gevonden")
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    if "name" in velden and accounts_col.find_one({"name": velden["name"], "_id": {"$ne": oid}}, collation=NAAM_COLLATIE):
        raise HTTPException(status_code=409, detail=f"Rekening '{velden['name']}' bestaat al")
    accounts_col.update_one({"_id": oid}, {"$set": velden})
    return met_aantal(accounts_col.find_one({"_id": oid}))


@router.delete("/accounts/{account_id}", status_code=204)
def rekening_verwijderen(account_id: str):
    """Contracten van deze rekening blijven bestaan, maar zonder rekening."""
    oid = parse_object_id(account_id, "id")
    find_or_404(accounts_col, {"_id": oid}, "Rekening niet gevonden")
    contracts_col.update_many({"accountId": oid}, {"$set": {"accountId": None}})
    accounts_col.delete_one({"_id": oid})


# ---------- Contracten ----------

def controleer(doc: dict):
    """Regels die over meerdere velden gaan (Pydantic kijkt per veld)."""
    if doc.get("renewal") in ("ends", "renews") and not doc.get("endDate"):
        raise HTTPException(status_code=422, detail="Vul een einddatum in (of kies 'per maand opzegbaar')")
    if doc.get("renewal") == "renews" and not (doc.get("renewEvery") and doc.get("renewUnit")):
        # Stilzwijgend verlengd zonder periode: meestal per jaar
        doc["renewEvery"], doc["renewUnit"] = 1, "years"
    if bool(doc.get("noticeEvery")) != bool(doc.get("noticeUnit")):
        raise HTTPException(status_code=422, detail="Opzegtermijn: vul aantal én eenheid in")
    if doc.get("accountId"):
        oid = parse_object_id(str(doc["accountId"]), "accountId")
        find_or_404(accounts_col, {"_id": oid}, "Rekening niet gevonden")
        doc["accountId"] = oid
    # Bedragen op datum, oudste eerst: zo leest de geschiedenis van boven naar beneden
    if doc.get("prices"):
        doc["prices"] = sorted(doc["prices"], key=lambda p: p["since"])
    return doc


@router.get("/contracts", response_model=list[Contract])
def contracten(include_archived: bool = False):
    query = {} if include_archived else {"archivedAt": None}
    return [verrijk(c) for c in contracts_col.find(query).sort("name", 1).collation(NAAM_COLLATIE)]


@router.get("/contracts/{contract_id}", response_model=Contract)
def contract(contract_id: str):
    oid = parse_object_id(contract_id, "id")
    return verrijk(find_or_404(contracts_col, {"_id": oid}, "Contract niet gevonden"))


@router.post("/contracts", response_model=Contract, status_code=201)
def contract_toevoegen(contract: ContractWrite):
    doc = controleer(contract.model_dump())
    doc.update({"document": None, "archivedAt": None, "notified": []})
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
    geheel = controleer({**huidig, **velden})
    opslaan = {veld: geheel[veld] for veld in velden}
    if geheel.get("renewal") == "renews":
        opslaan["renewEvery"], opslaan["renewUnit"] = geheel["renewEvery"], geheel["renewUnit"]
    contracts_col.update_one({"_id": oid}, {"$set": opslaan})
    return verrijk(contracts_col.find_one({"_id": oid}))


@router.delete("/contracts/{contract_id}", status_code=204)
def contract_beeindigen(contract_id: str):
    """Opgezegd of afgelopen: telt niet meer mee, maar blijft bewaard (met de bedragen)."""
    oid = parse_object_id(contract_id, "id")
    find_or_404(contracts_col, {"_id": oid, "archivedAt": None}, "Contract niet gevonden")
    contracts_col.update_one({"_id": oid}, {"$set": {"archivedAt": datetime.now(timezone.utc)}})


@router.post("/contracts/{contract_id}/restore", response_model=Contract)
def contract_terugzetten(contract_id: str):
    oid = parse_object_id(contract_id, "id")
    find_or_404(contracts_col, {"_id": oid, "archivedAt": {"$ne": None}}, "Geen beëindigd contract gevonden")
    contracts_col.update_one({"_id": oid}, {"$set": {"archivedAt": None}})
    return verrijk(contracts_col.find_one({"_id": oid}))


@router.delete("/contracts/{contract_id}/definitief", status_code=204)
def contract_verwijderen(contract_id: str):
    """Echt weg, met het document. Alleen voor een beëindigd contract (zoals bij apparaten)."""
    oid = parse_object_id(contract_id, "id")
    huidig = find_or_404(contracts_col, {"_id": oid, "archivedAt": {"$ne": None}}, "Beëindig het contract eerst")
    if huidig.get("document"):
        verwijder_bestand(huidig["document"]["fileId"])
    contracts_col.delete_one({"_id": oid})
