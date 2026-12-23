import json
import os
from datetime import datetime, timezone

from cryptography.hazmat.primitives import serialization
from fastapi import APIRouter
from py_vapid import Vapid, b64urlencode
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from pywebpush import WebPushException, webpush

from kern import instellingen
from kern.database import abonnementen_col, instellingen_col, leden_col
from kern.datum import vandaag
from kern.huishouden import EIGENAAR, VELD, als, kijker
from kern.verstuurd import onthoud

router = APIRouter(tags=["Meldingen"])

# Pushmeldingen op je telefoon ("web push"):
# 1. De app vraagt de browser om toestemming en krijgt een "abonnement" terug: een adres bij
#    de pushdienst van Google/Apple/Mozilla plus twee sleutels. Dat bewaren we hier.
# 2. Elke ochtend roept Cloud Scheduler POST /push/dagelijks aan. Elke module
#    kan dan een melding geven; die sturen we versleuteld naar elk abonnement.
# 3. De service worker op de telefoon (frontend/public/sw.js) toont het als melding.
#
# Om te bewijzen dat de berichten van ons komen, ondertekenen we ze met een sleutelpaar
# (VAPID). Dat maken we de eerste keer zelf aan en bewaren we in de database, zodat je niets
# hoeft in te stellen. Verandert het sleutelpaar, dan moet elk apparaat opnieuw aanmelden.

# Wie stuurt de meldingen (verplicht voor de pushdiensten): een https-adres of mailto:
VAPID_SUBJECT = os.environ.get("VAPID_SUBJECT", "https://homemaintenance.pages.dev")


def vapid_sleutels() -> dict:
    """Het sleutelpaar voor pushmeldingen; de eerste keer aangemaakt en bewaard."""
    doc = instellingen_col.find_one({"_id": "vapid"})
    if doc:
        return doc
    vapid = Vapid()
    vapid.generate_keys()
    publiek = vapid.public_key.public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    doc = {"_id": "vapid", "privatePem": vapid.private_pem().decode(), "publicKey": b64urlencode(publiek)}
    try:
        instellingen_col.insert_one(doc)
    except DuplicateKeyError:
        # Twee verzoeken tegelijk: de andere was eerder, gebruik die
        doc = instellingen_col.find_one({"_id": "vapid"})
    return doc


def stuur_naar_iedereen(bericht: dict) -> dict:
    """Stuur een melding naar alle aangemelde apparaten van deze persoon. Verlopen abonnementen ruimen we op."""
    sleutel = Vapid.from_pem(vapid_sleutels()["privatePem"].encode())
    verstuurd = mislukt = opgeruimd = 0
    for abonnement in abonnementen_col.find():
        try:
            webpush(
                subscription_info={"endpoint": abonnement["endpoint"], "keys": abonnement["keys"]},
                data=json.dumps(bericht),
                vapid_private_key=sleutel,
                vapid_claims={"sub": VAPID_SUBJECT},
                ttl=12 * 60 * 60,  # telefoon uit? Dan mag de pushdienst het 12 uur bewaren
            )
            verstuurd += 1
        except WebPushException as fout:
            status = fout.response.status_code if fout.response is not None else None
            if status in (404, 410):
                # 404/410: dit apparaat heeft zich afgemeld of de app is verwijderd
                abonnementen_col.delete_one({"_id": abonnement["_id"]})
                opgeruimd += 1
            else:
                mislukt += 1
    return {"verstuurd": verstuurd, "mislukt": mislukt, "opgeruimd": opgeruimd}


# ---------- Endpoints ----------

class Abonnement(BaseModel):
    # Zoals de browser het geeft (PushSubscription.toJSON()), plus een naam voor in Instellingen
    model_config = ConfigDict(extra="ignore")
    endpoint: str = Field(min_length=10, max_length=1000)
    keys: dict[str, str]
    apparaat: str | None = Field(default=None, max_length=80)


class Afmelding(BaseModel):
    endpoint: str


@router.get("/push/sleutel")
def publieke_sleutel():
    """De publieke sleutel die de browser nodig heeft om zich aan te melden."""
    return {"publicKey": vapid_sleutels()["publicKey"]}


@router.get("/push/abonnementen")
def abonnementen():
    """Welke apparaten zijn aangemeld (zonder de geheime sleutels)."""
    return [
        {"endpoint": a["endpoint"], "apparaat": a.get("apparaat"), "aangemeld": a.get("aangemeld")}
        for a in abonnementen_col.find().sort("aangemeld", 1)
    ]


@router.post("/push/abonnementen", status_code=201)
def aanmelden(abonnement: Abonnement):
    # Logt er een ander in op dezelfde telefoon, dan gaan de meldingen voortaan over die ander
    abonnementen_col.ruw.delete_many({"endpoint": abonnement.endpoint, EIGENAAR: {"$ne": kijker()}})
    # Opnieuw aanmelden met hetzelfde adres overschrijft het oude (geen dubbele meldingen)
    abonnementen_col.update_one(
        {"endpoint": abonnement.endpoint},
        {
            "$set": {"keys": abonnement.keys, "apparaat": abonnement.apparaat},
            "$setOnInsert": {"aangemeld": datetime.now(timezone.utc)},
        },
        upsert=True,
    )
    return {"aangemeld": True}


@router.post("/push/afmelden", status_code=204)
def afmelden(afmelding: Afmelding):
    abonnementen_col.delete_one({"endpoint": afmelding.endpoint})


@router.post("/push/test")
def testmelding():
    return stuur_naar_iedereen(
        {"titel": "Meldingen staan aan", "tekst": "Zo ziet een herinnering eruit.", "url": "/instellingen", "tag": "test"}
    )


@router.post("/push/dagelijks")
def dagelijkse_melding(forceer: bool = False):
    """Aangeroepen door Cloud Scheduler, elke ochtend om 08:00. Voor iedereen apart.

    Elke module mag één melding geven, alleen als er iets is (zie modules/<naam>/melding.py). Al
    verstuurd vandaag? Dan niet nog eens (Cloud Scheduler probeert het opnieuw als een verzoek te
    lang duurt). forceer=true negeert dat.
    """
    antwoorden, misgegaan = [], []
    for lid in leden_col.find({}, {VELD: 1}):
        try:
            with als(lid[VELD], lid["_id"]):
                antwoorden.append(_meldingen_van_vandaag(forceer))
        except Exception as fout:  # bij de een mag het de ander niet tegenhouden
            misgegaan.append(fout)
            print(f"FOUT bij de dagelijkse melding van {lid['_id']}: {fout!r}", flush=True)
    if misgegaan:
        raise misgegaan[0]  # Cloud Scheduler probeert het dan opnieuw
    return {"personen": antwoorden}


def _meldingen_van_vandaag(forceer: bool) -> dict:
    """De meldingen voor de huidige persoon."""
    from modules import MODULES  # pas hier: de modules gebruiken zelf ook de kern

    dag = vandaag()
    status = instellingen.lees("dagelijks")
    if status.get("laatsteDatum") == dag.isoformat() and not forceer:
        return {"overgeslagen": "vandaag al verstuurd"}

    # Eerst alles verzamelen, dan pas versturen: gaat er bij een module iets mis, dan krijg je bij de
    # volgende poging niet de helft dubbel
    meldingen = {m.naam: m.melding(dag) for m in MODULES if m.melding}
    antwoord = {**{naam: m.aantal if m else 0 for naam, m in meldingen.items()}, "verstuurd": 0, "mislukt": 0, "opgeruimd": 0}
    for melding in filter(None, meldingen.values()):
        resultaat = stuur_naar_iedereen(melding.bericht)
        for veld, aantal in resultaat.items():
            antwoord[veld] += aantal
        # Niets aangekomen? Dan morgen opnieuw proberen
        if resultaat["verstuurd"]:
            onthoud(melding.sleutels)

    if any(meldingen.values()):
        instellingen.wijzig("dagelijks", {"$set": {"laatsteDatum": dag.isoformat()}})
    # In de logs van Cloud Run, zodat je kunt nakijken wat er die ochtend gebeurde
    print(f"Dagelijkse melding: {antwoord}", flush=True)
    return antwoord
