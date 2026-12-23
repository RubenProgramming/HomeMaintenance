from bson import ObjectId
from fastapi import APIRouter, HTTPException

from kern.datum import als_dag, vandaag
from kern.delen import alleen_eigenaar, deel_route, namens_eigenaar, zichtbaar
from kern.helpers import find_or_404, parse_object_id
from modules.aangifte.gegevens import tax_items_col, zonder_documenten
from modules.inkomen.gegevens import businesses_col
from modules.inkomen.modellen import (
    Bedrijf,
    BedrijfUpdate,
    BedrijfWrite,
    ZzpBoekingWrite,
)
from modules.inkomen.regels import zzp_jaar

router = APIRouter(tags=["Inkomen"], dependencies=[namens_eigenaar(business_id=businesses_col)])
deel_route(router, "businesses", businesses_col, "Onderneming niet gevonden")

# Eigen onderneming (ZZP) bij Inkomen: geen contract, maar losse ontvangsten en kosten op datum.
# Per jaar telt de app ze op; die cijfers komen ook bij Aangifte te staan (koppel_bedrijven in modules/aangifte/regels.py).


def _bedrijf(business_id: str) -> dict:
    return find_or_404(businesses_col, {"_id": parse_object_id(business_id, "id")}, "Onderneming niet gevonden")


def verrijk(bedrijf: dict, jaar: int) -> dict:
    boekingen = sorted(bedrijf.get("entries") or [], key=lambda b: (als_dag(b["date"]), b["id"]), reverse=True)
    return {**bedrijf, "entries": boekingen, "year": zzp_jaar(bedrijf, jaar)}


def bedrijven(jaar: int) -> list[dict]:
    """Alle ondernemingen op naam, met de cijfers van dit jaar."""
    return sorted((verrijk(b, jaar) for b in zichtbaar(lambda: list(businesses_col.find()))), key=lambda b: b["name"].lower())


def _nu(oid) -> dict:
    return verrijk(find_or_404(businesses_col, {"_id": oid}, "Onderneming niet gevonden"), vandaag().year)


@router.post("/businesses", response_model=Bedrijf, status_code=201)
def bedrijf_toevoegen(bedrijf: BedrijfWrite):
    return _nu(businesses_col.insert_one({**bedrijf.model_dump(), "entries": []}).inserted_id)


@router.patch("/businesses/{business_id}", response_model=Bedrijf)
def bedrijf_wijzigen(business_id: str, wijziging: BedrijfUpdate):
    bedrijf = _bedrijf(business_id)
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    businesses_col.update_one({"_id": bedrijf["_id"]}, {"$set": velden})
    return _nu(bedrijf["_id"])


@router.delete("/businesses/{business_id}", status_code=204, dependencies=[alleen_eigenaar])
def bedrijf_verwijderen(business_id: str):
    """Echt weg, met alle ontvangsten en kosten. Een post bij Aangifte waar je zelf iets aan toevoegde
    (document, notitie, eigen bedrag of afgevinkt stuk) blijft staan, los van de onderneming."""
    bedrijf = _bedrijf(business_id)
    businesses_col.delete_one({"_id": bedrijf["_id"]})
    leeg = zonder_documenten({
        "businessId": bedrijf["_id"], "notes": None, "amountOverride": {"$ne": True}, "business.received": [],
    })
    tax_items_col.delete_many({"_id": {"$in": leeg}})
    tax_items_col.update_many(
        {"businessId": bedrijf["_id"]},
        {"$set": {"businessId": None, "calculatedBusiness": None, "amountOverride": False}},
    )


# ---------- Ontvangsten en kosten ----------
# Met $push en $pull: twee tegelijk (telefoon en computer) raken elkaar niet kwijt

@router.post("/businesses/{business_id}/entries", response_model=Bedrijf, status_code=201)
def boeking_toevoegen(business_id: str, boeking: ZzpBoekingWrite):
    bedrijf = _bedrijf(business_id)
    nieuw = {"id": str(ObjectId()), **boeking.model_dump()}
    # Verwijderde je de post bij Aangifte, maar komt er nu weer geld bij? Dan hoort hij er weer.
    jaar = als_dag(nieuw["date"]).year
    businesses_col.update_one({"_id": bedrijf["_id"]}, {"$push": {"entries": nieuw}, "$pull": {"taxSkip": jaar}})
    return _nu(bedrijf["_id"])


@router.put("/businesses/{business_id}/entries/{entry_id}", response_model=Bedrijf)
def boeking_wijzigen(business_id: str, entry_id: str, boeking: ZzpBoekingWrite):
    bedrijf = _bedrijf(business_id)
    klaar = businesses_col.update_one(
        {"_id": bedrijf["_id"], "entries.id": entry_id},
        {"$set": {"entries.$": {"id": entry_id, **boeking.model_dump()}}},
    )
    if not klaar.matched_count:
        raise HTTPException(status_code=404, detail="Dit bedrag staat er niet meer")
    return _nu(bedrijf["_id"])


@router.delete("/businesses/{business_id}/entries/{entry_id}", response_model=Bedrijf)
def boeking_verwijderen(business_id: str, entry_id: str):
    bedrijf = _bedrijf(business_id)
    businesses_col.update_one({"_id": bedrijf["_id"]}, {"$pull": {"entries": {"id": entry_id}}})
    return _nu(bedrijf["_id"])
