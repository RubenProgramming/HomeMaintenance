import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from kern import samenwonen, wie
from kern.database import leden_col, uitnodigingen_col
from kern.helpers import parse_object_id
from kern.huishouden import VELD, huidig, kijker
from kern.modellen import pyObjectId

router = APIRouter(tags=["Huishouden"])

# Wie er in huis zijn, iemand uitnodigen, en weer uit elkaar gaan (kern/samenwonen.py).
# Een uitnodiging is een link met een code. In de database staat alleen een hash van die code: wie de
# database of een back-up ziet, kan er niets mee.

GELDIG = timedelta(days=7)
MAX_OPEN = 5


class Lid(BaseModel):
    id: pyObjectId = Field(alias="_id")
    name: str | None = None
    email: str | None = None
    me: bool = False


class Uitnodiging(BaseModel):
    id: pyObjectId = Field(alias="_id")
    expiresAt: datetime


class Huishouden(BaseModel):
    signIn: bool                    # weet de app wie er inlogt?
    canEnable: str | None = None    # nog niet, maar het kan: het e-mailadres waarmee je nu bent ingelogd
    members: list[Lid]
    invites: list[Uitnodiging]


class NieuweUitnodiging(Uitnodiging):
    code: str


class Naam(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=40)


class Weggaan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    home: Literal["both", "stay", "take"]   # wie de apparaten en het onderhoud houdt, zie samenwonen.ga_weg


class UitnodigingInhoud(BaseModel):
    members: list[str]              # bij wie je komt
    mine: bool                      # je eigen uitnodiging: die is voor een ander
    expiresAt: datetime


def _ik() -> dict:
    return leden_col.find_one({"_id": kijker()})


def _leden(huishouden) -> list[dict]:
    return list(leden_col.find({VELD: huishouden}).sort("createdAt", 1))


def _noem(lid: dict) -> str:
    return lid.get("name") or lid.get("email") or "Iemand"


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def _uitnodiging(code: str) -> dict:
    gevonden = uitnodigingen_col.find_one({"codeHash": _hash(code), "expiresAt": {"$gt": datetime.now(timezone.utc)}})
    if not gevonden or not _leden(gevonden[VELD]):
        raise HTTPException(status_code=404, detail="Deze uitnodiging is verlopen of al gebruikt. Vraag om een nieuwe link.")
    return gevonden


@router.get("/household", response_model=Huishouden)
def huishouden(x_access_token: str | None = Header(default=None)):
    aan = wie.instelling() is not None
    gelezen = None if aan else wie.lees_token(x_access_token)
    return {
        "signIn": aan,
        "canEnable": gelezen["email"] if gelezen else None,
        "members": [{**lid, "me": lid["_id"] == kijker()} for lid in _leden(huidig())],
        "invites": list(uitnodigingen_col.find({VELD: huidig(), "expiresAt": {"$gt": datetime.now(timezone.utc)}}).sort("expiresAt", 1)),
    }


@router.post("/household/sign-in", status_code=204)
def inloggen_aanzetten(x_access_token: str | None = Header(default=None)):
    """Vanaf nu kijkt de app wie er is ingelogd. Alles wat er staat is van jou."""
    if wie.instelling():
        return
    try:
        wie.zet_aan(x_access_token)
    except wie.Onbekend as fout:
        raise HTTPException(status_code=409, detail=str(fout))


@router.patch("/household/me", status_code=204)
def naam_wijzigen(naam: Naam):
    leden_col.update_one({"_id": kijker()}, {"$set": {"name": naam.name}})


@router.post("/household/invites", response_model=NieuweUitnodiging, status_code=201)
def uitnodigen():
    """Een link die een week geldig is en één keer werkt."""
    if not wie.instelling():
        raise HTTPException(status_code=409, detail="Zet eerst inloggen aan, anders ziet de ander alles van jou")
    if uitnodigingen_col.count_documents({VELD: huidig(), "expiresAt": {"$gt": datetime.now(timezone.utc)}}) >= MAX_OPEN:
        raise HTTPException(status_code=409, detail="Er staan al te veel uitnodigingen open. Trek er eerst een in.")
    code = secrets.token_urlsafe(24)
    doc = {"codeHash": _hash(code), VELD: huidig(), "createdBy": kijker(), "expiresAt": datetime.now(timezone.utc) + GELDIG}
    doc["_id"] = uitnodigingen_col.insert_one(doc).inserted_id
    return {**doc, "code": code}


@router.delete("/household/invites/{invite_id}", status_code=204)
def uitnodiging_intrekken(invite_id: str):
    if not uitnodigingen_col.delete_one({"_id": parse_object_id(invite_id, "id"), VELD: huidig()}).deleted_count:
        raise HTTPException(status_code=404, detail="Uitnodiging niet gevonden")


@router.get("/household/join/{code}", response_model=UitnodigingInhoud)
def uitnodiging_bekijken(code: str):
    gevonden = _uitnodiging(code)
    return {
        "members": [_noem(lid) for lid in _leden(gevonden[VELD])],
        "mine": gevonden[VELD] == huidig(),
        "expiresAt": gevonden["expiresAt"],
    }


@router.post("/household/join/{code}", status_code=204)
def uitnodiging_aannemen(code: str):
    gevonden = _uitnodiging(code)
    if not wie.instelling():
        raise HTTPException(status_code=409, detail="Inloggen staat nog niet aan")
    samenwonen.sluit_aan(_ik(), gevonden[VELD])
    uitnodigingen_col.delete_one({"_id": gevonden["_id"]})


@router.post("/household/leave", status_code=204)
def uit_elkaar(keuze: Weggaan | None = None):
    samenwonen.ga_weg(_ik(), keuze.home if keuze else "stay")
