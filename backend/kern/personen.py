"""Wie er in huis wonen: jij, je partner, je kinderen (verzameling people).

Je vult het één keer in en elke module kan het gebruiken, zoals Toeslagen. Het hoort bij het huishouden: een
huisgenoot ziet en wijzigt hetzelfde. Wie kan inloggen staat er vanzelf bij, met de naam uit users; in people
staat van die persoon dan alleen wat erbij komt, zoals de geboortedatum.
"""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

from kern.database import db, leden_col
from kern.datum import als_dag, vandaag
from kern.helpers import find_or_404, parse_object_id
from kern.huishouden import VELD, EigenVerzameling, huidig, kijker

PEOPLE_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["kind"],
        "properties": {
            "kind": {"enum": ["adult", "child"]},
            "name": {"bsonType": ["string", "null"]},
            "birthDate": {"bsonType": ["date", "null"]},
            "userId": {"bsonType": "objectId"},  # alleen bij wie kan inloggen
        },
    }
}

people_col = EigenVerzameling(db["people"])
router = APIRouter(tags=["Personen"])


class PersoonWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=40)
    kind: Literal["adult", "child"]
    birthDate: datetime | None = None


class Persoon(BaseModel):
    id: str = Field(alias="_id")      # van wie kan inloggen: het id uit users
    name: str | None
    kind: str
    birthDate: datetime | None
    me: bool
    member: bool                      # kan inloggen


def klaarzetten() -> None:
    people_col.ruw.create_index(
        [(VELD, 1), ("userId", 1)], unique=True, partialFilterExpression={"userId": {"$type": "objectId"}}
    )


def wie_er_zijn() -> list[dict]:
    """Iedereen in huis: eerst wie kan inloggen, dan de andere volwassenen, dan de kinderen (oudste eerst)."""
    alle = list(people_col.find())
    van_lid = {p["userId"]: p for p in alle if p.get("userId")}
    leden = [
        {"_id": str(lid["_id"]), "name": lid.get("name") or lid.get("email"), "kind": "adult",
         "birthDate": van_lid.get(lid["_id"], {}).get("birthDate"), "me": lid["_id"] == kijker(), "member": True}
        for lid in leden_col.find({VELD: huidig()}).sort("createdAt", 1)
    ]
    anderen = [
        {"_id": str(p["_id"]), "name": p.get("name"), "kind": p["kind"], "birthDate": p.get("birthDate"), "me": False, "member": False}
        for p in alle if not p.get("userId")
    ]
    laatst = datetime.max.date()
    anderen.sort(key=lambda p: (p["kind"] == "child", als_dag(p["birthDate"]) or laatst, (p["name"] or "").lower()))
    return leden + anderen


def _controleer(persoon: PersoonWrite) -> dict:
    if persoon.birthDate and not 1900 <= als_dag(persoon.birthDate).year <= vandaag().year:
        raise HTTPException(status_code=422, detail="Vul een geldige geboortedatum in")
    return persoon.model_dump()


def _zet_bij_lid(lid, geboren: datetime | None) -> None:
    """Zonder upsert: die zou er een lege eigenaar bij zetten, en dat keurt het schema af."""
    if people_col.update_one({"userId": lid}, {"$set": {"birthDate": geboren}}).matched_count:
        return
    try:
        people_col.insert_one({"userId": lid, "kind": "adult", "birthDate": geboren})
    except DuplicateKeyError:  # tegelijk door een ander verzoek toegevoegd
        people_col.update_one({"userId": lid}, {"$set": {"birthDate": geboren}})


@router.get("/people", response_model=list[Persoon])
def personen():
    return wie_er_zijn()


@router.post("/people", response_model=list[Persoon], status_code=201)
def persoon_toevoegen(persoon: PersoonWrite):
    people_col.insert_one(_controleer(persoon))
    return wie_er_zijn()


@router.put("/people/{person_id}", response_model=list[Persoon])
def persoon_wijzigen(person_id: str, persoon: PersoonWrite):
    """Van wie kan inloggen alleen de geboortedatum: de naam kiest ieder zelf, bij Huishouden."""
    oid, velden = parse_object_id(person_id, "id"), _controleer(persoon)
    if leden_col.find_one({"_id": oid, VELD: huidig()}, {"_id": 1}):
        _zet_bij_lid(oid, velden["birthDate"])
    else:
        find_or_404(people_col, {"_id": oid}, "Persoon niet gevonden")
        people_col.update_one({"_id": oid}, {"$set": velden})
    return wie_er_zijn()


@router.delete("/people/{person_id}", status_code=204)
def persoon_verwijderen(person_id: str):
    if not people_col.delete_one({"_id": parse_object_id(person_id, "id")}).deleted_count:
        raise HTTPException(status_code=404, detail="Persoon niet gevonden")


def neem_mee(lid, oud, nieuw, iedereen: bool) -> None:
    """Bij verhuizen naar een ander huishouden: van wie alleen woonde komt ook wie er verder was mee."""
    people_col.ruw.update_many({VELD: oud, **({} if iedereen else {"userId": lid})}, {"$set": {VELD: nieuw}})
