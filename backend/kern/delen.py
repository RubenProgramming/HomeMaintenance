"""Persoonlijke gegevens delen met je huishouden.

Een contract, rekening of inkomen is van één persoon (kern/huishouden.py). De eigenaar kan het delen
(shared). De rekenregels van een module merken daar niets van: die werken altijd met de gegevens van één
persoon. Wil iemand iets van een ander zien of wijzigen, dan kijkt deze plek of het gedeeld is, en gaat het
daarna namens de eigenaar. Zo komt een nieuw bedrag van je partner ook in jouw aangifte.
"""
from typing import Callable, Iterator

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from kern.database import leden_col
from kern.helpers import parse_object_id
from kern.huishouden import (
    EIGENAAR,
    GEDEELD,
    VELD,
    EigenVerzameling,
    ga_namens,
    huidig,
    kijker,
    namens,
    persoon,
)


def huisgenoten() -> list[ObjectId]:
    """De anderen in het huishouden."""
    return [u["_id"] for u in leden_col.find({VELD: huidig(), "_id": {"$ne": kijker()}}, {"_id": 1}).sort("createdAt", 1)]


def van_iedereen(haal: Callable[[], list[dict]]) -> Iterator[tuple[ObjectId, list[dict]]]:
    """Per persoon wat je mag zien: van jezelf alles, van een ander alleen wat gedeeld is."""
    yield kijker(), haal()
    for ander in huisgenoten():
        with namens(ander):
            gedeeld = [d for d in haal() if d.get(GEDEELD)]
        if gedeeld:
            yield ander, gedeeld


def zichtbaar(haal: Callable[[], list[dict]]) -> list[dict]:
    return [d for _, docs in van_iedereen(haal) for d in docs]


def _filter() -> dict:
    return {VELD: huidig(), "$or": [{EIGENAAR: kijker()}, {GEDEELD: True}]}


def tel_zichtbaar(col: EigenVerzameling, zoek: dict) -> int:
    """Hoeveel hiervan degene ziet die is ingelogd."""
    return col.ruw.count_documents({"$and": [zoek, _filter()]})


def vind_zichtbaar(col: EigenVerzameling, oid: ObjectId) -> dict | None:
    return col.ruw.find_one({"$and": [{"_id": oid}, _filter()]}, {VELD: 0})


def los_in_huis(col: EigenVerzameling, zoek: dict, wijziging: dict) -> None:
    """Een verwijzing opruimen of omzetten bij iedereen in huis, ook waar je niet bij kunt: anders wijst
    het contract van je partner naar een rekening die er niet meer is."""
    col.ruw.update_many({**zoek, VELD: huidig()}, wijziging)


def namens_eigenaar(**verzamelingen: EigenVerzameling):
    """Voor een router: verzoeken over iets wat een ander met jou deelt gaan namens die ander.

    namens_eigenaar(contract_id=contracts_col): komt contract_id voor in het adres, dan is dat het contract.
    Is het niet gedeeld, dan verandert er niets en vindt de route het gewoon niet (404).
    """
    async def kijk(request: Request):  # async: alleen dan geldt ga_namens ook voor de route zelf
        for veld, col in verzamelingen.items():
            waarde = request.path_params.get(veld)
            if waarde and ObjectId.is_valid(waarde):
                doc = await run_in_threadpool(vind_zichtbaar, col, ObjectId(waarde))
                if doc:
                    ga_namens(doc[EIGENAAR])

    return Depends(kijk)


def _alleen_eigenaar():
    if persoon() != kijker():
        raise HTTPException(status_code=403, detail="Dit is van je huisgenoot. Alleen die kan dit doen.")


alleen_eigenaar = Depends(_alleen_eigenaar)


class Delen(BaseModel):
    shared: bool


def deel_route(router: APIRouter, pad: str, col: EigenVerzameling, niet_gevonden: str) -> None:
    """PUT /<pad>/{id}/shared: delen met je huishouden, of weer voor jezelf houden. Alleen van jezelf."""
    @router.put(f"/{pad}/{{item_id}}/shared", status_code=204)
    def delen(item_id: str, keuze: Delen):
        with namens(kijker()):
            klaar = col.update_one({"_id": parse_object_id(item_id, "id")}, {"$set": {GEDEELD: keuze.shared}})
        if not klaar.matched_count:
            raise HTTPException(status_code=404, detail=niet_gevonden)
