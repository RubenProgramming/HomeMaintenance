from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, HTTPException

from kern.delen import alleen_eigenaar, deel_route, namens_eigenaar
from kern.helpers import find_or_404, parse_object_id
from modules.lijstjes import regels
from modules.lijstjes.gegevens import todo_lists_col
from modules.lijstjes.modellen import Lijst, LijstNieuw, LijstWrite, TaakUpdate, TaakWrite

router = APIRouter(tags=["Lijstjes"], dependencies=[namens_eigenaar(list_id=todo_lists_col)])
deel_route(router, "lists", todo_lists_col, "Lijst niet gevonden")

# Elke wijziging raakt alleen die ene taak aan ($push, $pull, items.$): twee mensen kunnen tegelijk
# in een gedeelde lijst bezig zijn zonder elkaars werk te overschrijven.


def _lijst(list_id: str) -> dict:
    return find_or_404(todo_lists_col, {"_id": parse_object_id(list_id, "id")}, "Lijst niet gevonden")


def _wijzig(list_id: str, wijziging: dict, taak: str | None = None) -> dict:
    zoek = {"_id": parse_object_id(list_id, "id")} | ({"items.id": taak} if taak else {})
    if not todo_lists_col.update_one(zoek, wijziging).matched_count:
        raise HTTPException(status_code=404, detail="Taak niet gevonden" if taak else "Lijst niet gevonden")
    return _lijst(list_id)


def _klaar(done: bool) -> datetime | None:
    return datetime.now(timezone.utc) if done else None


@router.get("/lists", response_model=list[Lijst])
def alle_lijsten():
    return regels.lijsten()


@router.post("/lists", response_model=Lijst, status_code=201)
def lijst_toevoegen(lijst: LijstNieuw):
    laatste = todo_lists_col.find_one({}, sort=[("order", -1)])
    nieuw = {**lijst.model_dump(), "order": laatste["order"] + 1 if laatste else 0, "items": []}
    return todo_lists_col.find_one({"_id": todo_lists_col.insert_one(nieuw).inserted_id})


@router.patch("/lists/{list_id}", response_model=Lijst)
def lijst_hernoemen(list_id: str, lijst: LijstWrite):
    return _wijzig(list_id, {"$set": {"name": lijst.name}})


@router.delete("/lists/{list_id}", status_code=204, dependencies=[alleen_eigenaar])
def lijst_verwijderen(list_id: str):
    lijst = _lijst(list_id)
    if lijst.get("main"):
        raise HTTPException(status_code=409, detail="Je algemene lijst kun je niet verwijderen")
    todo_lists_col.delete_one({"_id": lijst["_id"]})


@router.delete("/lists/{list_id}/done", response_model=Lijst)
def afgeronde_taken_wissen(list_id: str):
    return _wijzig(list_id, {"$pull": {"items": {"doneAt": {"$ne": None}}}})


@router.post("/lists/{list_id}/items", response_model=Lijst, status_code=201)
def taak_toevoegen(list_id: str, taak: TaakWrite):
    doc = {"id": str(ObjectId()), **taak.model_dump(exclude={"done", "position"}), "doneAt": _klaar(taak.done)}
    plek = {} if taak.position is None else {"$position": taak.position}
    return _wijzig(list_id, {"$push": {"items": {"$each": [doc], **plek}}})


@router.patch("/lists/{list_id}/items/{item_id}", response_model=Lijst)
def taak_wijzigen(list_id: str, item_id: str, wijziging: TaakUpdate):
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    if "done" in velden:
        velden["doneAt"] = _klaar(velden.pop("done"))
    return _wijzig(list_id, {"$set": {f"items.$.{veld}": waarde for veld, waarde in velden.items()}}, item_id)


@router.delete("/lists/{list_id}/items/{item_id}", response_model=Lijst)
def taak_verwijderen(list_id: str, item_id: str):
    return _wijzig(list_id, {"$pull": {"items": {"id": item_id}}}, item_id)
