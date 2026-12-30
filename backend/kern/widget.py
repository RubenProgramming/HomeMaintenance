"""Een widget op je telefoon (via de app Scriptable), die zonder in te loggen iets kleins mag lezen.

Een widget kan niet door de inlogpagina van Cloudflare. Daarom praat hij rechtstreeks met de backend, met een
eigen code. Die code geeft alleen toegang tot de adressen in OPEN_MET_CODE: lezen, en niets over geld. In de
database staat alleen een hash. Een nieuwe code maken of hem intrekken kan alleen als je gewoon bent ingelogd.
"""
import hashlib
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Request
from pydantic import BaseModel

from kern.database import leden_col
from kern.huishouden import kijker

router = APIRouter(tags=["Widget"])

# Precies deze adressen, alleen met GET. main.py vraagt hier de code in plaats van de sleutel van de app.
OPEN_MET_CODE = {"/widget/onderhoud"}


class Widget(BaseModel):
    createdAt: datetime | None = None   # leeg: er is geen widget


class NieuweWidget(BaseModel):
    code: str                           # zie je alleen nu
    address: str                        # waar de widget zijn gegevens haalt


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def wie_heeft(authorization: str | None) -> dict | None:
    """De persoon bij "Bearer <code>", of None als die code niet (meer) bestaat."""
    soort, _, code = (authorization or "").partition(" ")
    if soort.lower() != "bearer" or not code:
        return None
    return leden_col.find_one({"widget.codeHash": _hash(code)})


@router.get("/widget-code", response_model=Widget)
def widget():
    return (leden_col.find_one({"_id": kijker()}, {"widget": 1}) or {}).get("widget") or {}


@router.post("/widget-code", response_model=NieuweWidget, status_code=201)
def nieuwe_code(request: Request):
    """Eén code per persoon: een nieuwe maakt de vorige ongeldig."""
    code = secrets.token_urlsafe(32)
    leden_col.update_one(
        {"_id": kijker()}, {"$set": {"widget": {"codeHash": _hash(code), "createdAt": datetime.now(timezone.utc)}}}
    )
    # Het adres waarop Cloudflare ons net bereikte. Cloud Run regelt https zelf, dus dat zien we hier niet.
    host = request.url.netloc
    schema = "http" if request.url.hostname in ("localhost", "127.0.0.1") else "https"
    return {"code": code, "address": f"{schema}://{host}/widget/onderhoud"}


@router.delete("/widget-code", status_code=204)
def intrekken():
    leden_col.update_one({"_id": kijker()}, {"$unset": {"widget": ""}})
