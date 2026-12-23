from fastapi import APIRouter, HTTPException

from kern.database import NAAM_COLLATIE
from kern.delen import (
    alleen_eigenaar,
    deel_route,
    namens_eigenaar,
    tel_zichtbaar,
    zichtbaar,
)
from kern.helpers import find_or_404, parse_object_id
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import lopend_filter
from modules.vermogen import regels as vermogen
from modules.vermogen.gegevens import accounts_col
from modules.vermogen.modellen import (
    Account,
    AccountMerge,
    AccountUpdate,
    AccountWrite,
    Balance,
    Vermogen,
)

router = APIRouter(tags=["Vermogen"], dependencies=[namens_eigenaar(account_id=accounts_col)])
deel_route(router, "accounts", accounts_col, "Rekening niet gevonden")

# Rekeningen, beleggingen, bezit en schulden. Bij Vaste lasten kies je er een betaalrekening uit,
# bij Aangifte staat elke rekening die in box 3 hoort vanzelf klaar. De regels staan in regels.py.


def _rekening(account_id: str) -> dict:
    return find_or_404(accounts_col, {"_id": parse_object_id(account_id, "id")}, "Rekening niet gevonden")


def met_aantal(rekening: dict) -> dict:
    rekening["type"] = vermogen.soort(rekening)
    rekening["contractCount"] = tel_zichtbaar(contracts_col, {"accountId": rekening["_id"], **lopend_filter()})
    return rekening


def _naam_vrij(naam: str, behalve=None):
    if accounts_col.find_one({"name": naam, "_id": {"$ne": behalve}}, collation=NAAM_COLLATIE):
        raise HTTPException(status_code=409, detail=f"Rekening '{naam}' bestaat al")


@router.get("/wealth", response_model=Vermogen)
def overzicht():
    return vermogen.overzicht()


@router.get("/accounts", response_model=list[Account])
def betaalrekeningen():
    """Rekeningen waarvan je kunt betalen (voor Vaste lasten), en alle andere waar al een contract aan hangt."""
    alle = [met_aantal(r) for r in zichtbaar(lambda: list(accounts_col.find().sort("order", 1)))]
    return [r for r in alle if r["contractCount"] or (vermogen.box3_type(r) == "bank" and not r.get("closedAt"))]


@router.post("/accounts", response_model=Account, status_code=201)
def rekening_toevoegen(rekening: AccountWrite):
    _naam_vrij(rekening.name)
    doc = rekening.model_dump(exclude={"balances"})
    if doc["number"]:
        doc["last4"] = vermogen.laatste4(doc["number"])
    doc.update({"order": vermogen.volgorde(), "balances": []})
    doc["_id"] = accounts_col.insert_one(doc).inserted_id
    try:
        for stand in rekening.balances:
            vermogen.zet_stand(doc["_id"], stand.date, stand.amount)
    except HTTPException:
        vermogen.verwijder(doc)  # niet half bewaren
        raise
    if "type" in rekening.model_fields_set:  # via Vermogen, niet als snelle naam bij een contract
        vermogen.zorg_voor_post(doc)
    return met_aantal(accounts_col.find_one({"_id": doc["_id"]}))


@router.patch("/accounts/{account_id}", response_model=Account)
def rekening_wijzigen(account_id: str, wijziging: AccountUpdate):
    oud = _rekening(account_id)
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    if "name" in velden:
        _naam_vrij(velden["name"], oud["_id"])
    if velden.get("number"):
        velden["last4"] = vermogen.laatste4(velden["number"])
    accounts_col.update_one({"_id": oud["_id"]}, {"$set": velden})
    vermogen.rekening_gewijzigd(oud, _rekening(account_id))
    return met_aantal(_rekening(account_id))


@router.delete("/accounts/{account_id}", status_code=204, dependencies=[alleen_eigenaar])
def rekening_verwijderen(account_id: str):
    """Contracten van deze rekening blijven bestaan, maar zonder rekening."""
    vermogen.verwijder(_rekening(account_id))


@router.put("/accounts/{account_id}/balances", response_model=Account)
def stand_bijwerken(account_id: str, stand: Balance):
    """De stand op een datum; stond er op die dag al een, dan vervangt deze hem."""
    rekening = _rekening(account_id)
    vermogen.zet_stand(rekening["_id"], stand.date, stand.amount)
    return met_aantal(_rekening(account_id))


@router.delete("/accounts/{account_id}/balances/{datum}", response_model=Account)
def stand_verwijderen(account_id: str, datum: str):
    """Een tussentijdse stand weg (datum als 2026-06-30). Die van 1 januari wijzig je bij Aangifte."""
    rekening = _rekening(account_id)
    rest = [s for s in rekening.get("balances") or [] if s["date"].strftime("%Y-%m-%d") != datum]
    accounts_col.update_one({"_id": rekening["_id"]}, {"$set": {"balances": rest}})
    return met_aantal(_rekening(account_id))


@router.post("/accounts/{account_id}/merge", response_model=Account, dependencies=[alleen_eigenaar])
def rekening_samenvoegen(account_id: str, met: AccountMerge):
    """Deze rekening gaat op in `into`: contracten, standen en posten bij Aangifte verhuizen mee."""
    vermogen.voeg_samen(_rekening(account_id), _rekening(met.into))
    return met_aantal(_rekening(met.into))
