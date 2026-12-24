from fastapi import APIRouter

from modules.situatie.modellen import Situatie, SituatieUpdate
from modules.situatie.profiel import mijn_situatie, wijzig

router = APIRouter(tags=["Mijn situatie"])


@router.get("/situation", response_model=Situatie)
def situatie():
    return mijn_situatie()


@router.patch("/situation", response_model=Situatie)
def situatie_wijzigen(wijziging: SituatieUpdate):
    wijzig(wijziging.model_dump(exclude_unset=True))
    return mijn_situatie()
