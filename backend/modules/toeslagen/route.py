from fastapi import APIRouter, HTTPException, Query

from modules.toeslagen.gegevens import zet
from modules.toeslagen.modellen import SituatieWrite, StatusWrite, ToeslagenJaar
from modules.toeslagen.overzicht import (
    SOORTEN,
    jaren,
    overzicht,
    standaard_jaar,
    zet_status,
)

router = APIRouter(tags=["Toeslagen"])

# Waar je recht op hebt, per jaar. Rekenen staat in regels.py, je situatie en de uitleg in overzicht.py.


def _bekend(year: int) -> None:
    if year not in jaren():
        raise HTTPException(status_code=404, detail=f"De bedragen van {year} staan niet in de app")


@router.get("/benefits", response_model=ToeslagenJaar)
def toeslagen(year: int | None = Query(default=None, ge=2000, le=2100)):
    """Zonder jaar: dit jaar."""
    return overzicht(standaard_jaar() if year is None else year)


@router.put("/benefits/{year}", response_model=ToeslagenJaar)
def situatie_wijzigen(year: int, situatie: SituatieWrite):
    _bekend(year)
    velden = situatie.model_dump()
    if not velden["partner"]:
        velden.update({"partnerIncome": None, "partnerAssets": None})
    if velden["owner"]:
        velden["rent"] = None
    zet(year, velden)
    return overzicht(year)


@router.put("/benefits/{year}/{kind}", response_model=ToeslagenJaar)
def status_wijzigen(year: int, kind: str, keuze: StatusWrite):
    """Aangevraagd of niet nodig, en wat je krijgt."""
    if kind not in SOORTEN:
        raise HTTPException(status_code=404, detail="Deze toeslag kennen we niet")
    _bekend(year)
    zet_status(year, kind, keuze.status, keuze.received)
    return overzicht(year)
