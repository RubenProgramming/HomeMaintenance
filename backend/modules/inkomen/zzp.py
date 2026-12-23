from fastapi import APIRouter, HTTPException

from kern.datum import als_dag, vandaag
from kern.delen import alleen_eigenaar, deel_route, namens_eigenaar, zichtbaar
from kern.helpers import find_or_404, parse_object_id
from modules.aangifte.bronnen import bron_weg
from modules.inkomen.gegevens import (
    als_boeking,
    businesses_col,
    met_boekingen,
    zzp_boekingen,
)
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
# Per jaar telt de app ze op; die cijfers komen ook bij Aangifte te staan (aangifte.py).


def _bedrijf(business_id: str) -> dict:
    return find_or_404(businesses_col, {"_id": parse_object_id(business_id, "id")}, "Onderneming niet gevonden")


def verrijk(bedrijf: dict, jaar: int) -> dict:
    return {**bedrijf, "year": zzp_jaar(bedrijf, jaar)}


def bedrijven(jaar: int) -> list[dict]:
    """Alle ondernemingen op naam, met de cijfers van dit jaar."""
    return sorted((verrijk(b, jaar) for b in zichtbaar(lambda: met_boekingen(list(businesses_col.find())))), key=lambda b: b["name"].lower())


def _nu(oid) -> dict:
    return verrijk(met_boekingen([find_or_404(businesses_col, {"_id": oid}, "Onderneming niet gevonden")])[0], vandaag().year)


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
    zzp_boekingen.alles_weg(bedrijf["_id"])
    businesses_col.delete_one({"_id": bedrijf["_id"]})
    bron_weg("business", bedrijf["_id"])


# ---------- Ontvangsten en kosten ----------

@router.post("/businesses/{business_id}/entries", response_model=Bedrijf, status_code=201)
def boeking_toevoegen(business_id: str, boeking: ZzpBoekingWrite):
    bedrijf = _bedrijf(business_id)
    zzp_boekingen.voeg_toe(bedrijf["_id"], **als_boeking(boeking.model_dump()))
    # Verwijderde je de post bij Aangifte, maar komt er nu weer geld bij? Dan hoort hij er weer.
    businesses_col.update_one({"_id": bedrijf["_id"]}, {"$pull": {"taxSkip": als_dag(boeking.date).year}})
    return _nu(bedrijf["_id"])


@router.put("/businesses/{business_id}/entries/{entry_id}", response_model=Bedrijf)
def boeking_wijzigen(business_id: str, entry_id: str, boeking: ZzpBoekingWrite):
    bedrijf = _bedrijf(business_id)
    if not zzp_boekingen.wijzig(bedrijf["_id"], parse_object_id(entry_id, "id"), **als_boeking(boeking.model_dump())):
        raise HTTPException(status_code=404, detail="Dit bedrag staat er niet meer")
    return _nu(bedrijf["_id"])


@router.delete("/businesses/{business_id}/entries/{entry_id}", response_model=Bedrijf)
def boeking_verwijderen(business_id: str, entry_id: str):
    bedrijf = _bedrijf(business_id)
    zzp_boekingen.weg(bedrijf["_id"], parse_object_id(entry_id, "id"))
    return _nu(bedrijf["_id"])
