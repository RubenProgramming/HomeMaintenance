from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, HTTPException

from kern.delen import alleen_eigenaar, deel_route, namens_eigenaar
from kern.helpers import find_or_404, parse_object_id
from modules.lijstjes import regels
from modules.lijstjes.gegevens import todo_lists_col
from modules.lijstjes.modellen import Lijst, LijstNieuw, LijstUpdate, StapUpdate, StapWrite, TaakUpdate, TaakWrite

router = APIRouter(tags=["Lijstjes"], dependencies=[namens_eigenaar(list_id=todo_lists_col)])
deel_route(router, "lists", todo_lists_col, "Lijst niet gevonden")

# Elke wijziging raakt alleen die ene taak aan ($push, $pull, items.$): twee mensen kunnen tegelijk
# in een gedeelde lijst bezig zijn zonder elkaars werk te overschrijven.


def _lijst(list_id: str) -> dict:
    return find_or_404(todo_lists_col, {"_id": parse_object_id(list_id, "id")}, "Lijst niet gevonden")


def _wijzig(list_id: str, wijziging: dict, taak: str | None = None) -> dict:
    zoek = {"_id": parse_object_id(list_id, "id")} | ({"items": {"$elemMatch": {"id": taak}}} if taak else {})
    if not todo_lists_col.update_one(zoek, wijziging).matched_count:
        raise HTTPException(status_code=404, detail="Taak niet gevonden" if taak else "Lijst niet gevonden")
    return _lijst(list_id)


def _klaar(done: bool) -> datetime | None:
    return datetime.now(timezone.utc) if done else None


def _stap(stap: StapWrite) -> dict:
    return {"id": str(ObjectId()), **stap.model_dump()}


@router.get("/lists", response_model=list[Lijst])
def alle_lijsten():
    return regels.lijsten()


@router.post("/lists", response_model=Lijst, status_code=201)
def lijst_toevoegen(lijst: LijstNieuw):
    laatste = todo_lists_col.find_one({}, sort=[("order", -1)])
    nieuw = {**lijst.model_dump(), "order": laatste["order"] + 1 if laatste else 0, "items": []}
    return todo_lists_col.find_one({"_id": todo_lists_col.insert_one(nieuw).inserted_id})


@router.patch("/lists/{list_id}", response_model=Lijst)
def lijst_wijzigen(list_id: str, wijziging: LijstUpdate):
    velden = wijziging.model_dump(exclude_unset=True)
    if not velden:
        raise HTTPException(status_code=422, detail="Geen velden om te wijzigen")
    return _wijzig(list_id, {"$set": velden})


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
    doc = {"id": str(ObjectId()), **taak.model_dump(exclude={"done", "position", "steps"}), "doneAt": _klaar(taak.done),
           "steps": [_stap(s) for s in taak.steps]}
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


@router.post("/lists/{list_id}/items/{item_id}/steps", response_model=Lijst, status_code=201)
def stap_toevoegen(list_id: str, item_id: str, stap: StapWrite):
    return _wijzig(list_id, {"$push": {"items.$.steps": _stap(stap)}}, item_id)


@router.patch("/lists/{list_id}/items/{item_id}/steps/{step_id}", response_model=Lijst)
def stap_afvinken(list_id: str, item_id: str, step_id: str, wijziging: StapUpdate):
    for _ in range(3):
        plek = _plek_van_stap(_lijst(list_id), item_id, step_id)
        # Schoof er net iets op door een ander, dan klopt de plek niet meer en zoeken we hem opnieuw
        zoek = {"_id": parse_object_id(list_id, "id"), f"{plek}.id": step_id}
        if todo_lists_col.update_one(zoek, {"$set": {f"{plek}.done": wijziging.done}}).matched_count:
            return _lijst(list_id)
    raise HTTPException(status_code=409, detail="Het lijstje is net gewijzigd. Probeer het nog eens.")


def _plek_van_stap(lijst: dict, item_id: str, step_id: str) -> str:
    for t, taak in enumerate(lijst["items"]):
        for s, stap in enumerate(taak.get("steps", [])):
            if (taak["id"], stap["id"]) == (item_id, step_id):
                return f"items.{t}.steps.{s}"
    raise HTTPException(status_code=404, detail="Stap niet gevonden")


@router.delete("/lists/{list_id}/items/{item_id}/steps/{step_id}", response_model=Lijst)
def stap_verwijderen(list_id: str, item_id: str, step_id: str):
    return _wijzig(list_id, {"$pull": {"items.$.steps": {"id": step_id}}}, item_id)
