"""Wie gebruikt de app?

Cloudflare Access staat voor de app en laat alleen binnen wie op de lijst staat. Bij elk verzoek stuurt
Access een bewijs mee (een ondertekend token) met het e-mailadres. Dat bewijs controleren we hier zelf:
klopt de handtekening van Cloudflare, en is het voor deze app?

Tot je dit aanzet (Instellingen, Huishouden) is iedereen de eerste persoon, zoals het altijd was.
Kom je er door een fout niet meer in, zet dan INLOGGEN=uit op Cloud Run (docs/live-zetten.md, hoofdstuk 5).
"""
import os
import re
from datetime import datetime, timezone

import jwt
from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from kern.database import huishoudens_col, instellingen_col, leden_col, omzettingen_col
from kern.huishouden import EIGENAAR, VELD

ISSUER = re.compile(r"https://[a-z0-9-]+\.cloudflareaccess\.com")


class Onbekend(Exception):
    """Dit verzoek heeft geen geldig bewijs van wie het is."""

    def __init__(self, uitleg: str, status: int = 401):
        super().__init__(uitleg)
        self.status = status


_sleutels: dict[str, jwt.PyJWKClient] = {}


def _controleer(token: str | None, iss: str, aud: str) -> dict:
    """De inhoud van het token, als de handtekening klopt en het voor deze app is."""
    if not token:
        raise Onbekend("Log opnieuw in")
    if iss not in _sleutels:  # één keer maken: hij onthoudt de sleutels, die Cloudflare zelden wisselt
        _sleutels[iss] = jwt.PyJWKClient(f"{iss}/cdn-cgi/access/certs", lifespan=3600, timeout=5)
    try:
        sleutel = _sleutels[iss].get_signing_key_from_jwt(token).key
        inhoud = jwt.decode(token, sleutel, algorithms=["RS256"], audience=aud, issuer=iss, leeway=30,
                            options={"require": ["exp", "iat", "aud", "iss"]})
    except jwt.PyJWKClientConnectionError as fout:
        raise Onbekend("We kunnen even niet controleren wie je bent. Probeer het zo nog eens.", 503) from fout
    except jwt.PyJWTError as fout:
        raise Onbekend("Je bent niet meer ingelogd. Ververs de app.") from fout
    if not isinstance(inhoud.get("email"), str) or not inhoud["email"].strip():
        raise Onbekend("Bij deze inlog hoort geen e-mailadres")
    return inhoud


def instelling() -> dict | None:
    """Hoe we inloggen controleren, of None als het (nog) niet aan staat."""
    if os.environ.get("INLOGGEN") == "uit":
        return None
    return instellingen_col.find_one({"_id": "inloggen"})


def lees_token(token: str | None) -> dict | None:
    """Het token van nu, gecontroleerd met de sleutels van het team dat erin staat. None als dat niet lukt.
    Alleen om inloggen aan te zetten: daarna staan team en app vast in de database."""
    try:
        los = jwt.decode(token or "", options={"verify_signature": False})
        iss, aud = los.get("iss", ""), los.get("aud")
        aud = aud[0] if isinstance(aud, list) and len(aud) == 1 else aud
        if not ISSUER.fullmatch(iss) or not isinstance(aud, str):
            return None
        return {"iss": iss, "aud": aud, "email": _email(_controleer(token, iss, aud))}
    except (jwt.PyJWTError, Onbekend):
        return None


def zet_aan(token: str | None) -> dict:
    """Vanaf nu telt wie er inlogt. Wie dit aanzet is de eerste persoon, met alles wat er al staat."""
    gelezen = lees_token(token)
    if not gelezen:
        raise Onbekend("Cloudflare geeft niet door wie er is ingelogd")
    leden_col.update_one({"_id": eerste()["_id"]}, {"$set": {"email": gelezen["email"]}})
    instellingen_col.update_one(
        {"_id": "inloggen"}, {"$setOnInsert": {"iss": gelezen["iss"], "aud": gelezen["aud"]}}, upsert=True
    )
    return gelezen


def _email(inhoud: dict) -> str:
    return inhoud["email"].strip().lower()


def eerste() -> dict:
    return leden_col.find_one({"_id": omzettingen_col.find_one({"_id": "eerste-persoon"})[EIGENAAR]})


def bepaal(token: str | None) -> dict:
    """De persoon bij dit verzoek: { _id, householdId, ... }. Onbekend als het bewijs niet klopt."""
    aan = instelling()
    if not aan:
        return eerste()
    email = _email(_controleer(token, aan["iss"], aan["aud"]))
    return leden_col.find_one({"email": email}) or _nieuw(email)


def _nieuw(email: str) -> dict:
    """Voor het eerst hier: een eigen, leeg huishouden. Wie erbij mag bepaalt Cloudflare Access."""
    from kern.huishouden import als
    from kern.opstarten import begin
    from modules import MODULES  # pas hier: de modules gebruiken zelf ook de kern

    nu = datetime.now(timezone.utc)
    lid = {"_id": ObjectId(), "email": email, "name": None, VELD: ObjectId(), "createdAt": nu}
    huishoudens_col.insert_one({"_id": lid[VELD], "name": "Ons huis", "createdAt": nu})
    try:
        leden_col.insert_one(lid)
    except DuplicateKeyError:  # twee verzoeken tegelijk
        huishoudens_col.delete_one({"_id": lid[VELD]})
        return leden_col.find_one({"email": email})
    with als(lid[VELD], lid["_id"]):
        begin(MODULES)
    return lid
