import json
import os
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives import serialization
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field
from py_vapid import Vapid, b64urlencode
from pymongo.errors import DuplicateKeyError
from pywebpush import WebPushException, webpush

from database import db, assets_col, tasks_col, contracts_col
from belasting import herinnering
from lasten import meldingen_voor

router = APIRouter(tags=["Meldingen"])

# Pushmeldingen op je telefoon ("web push"):
# 1. De app vraagt de browser om toestemming en krijgt een "abonnement" terug: een adres bij
#    de pushdienst van Google/Apple/Mozilla plus twee sleutels. Dat bewaren we hier.
# 2. Elke ochtend roept Cloud Scheduler POST /push/dagelijks aan. Moet er vandaag iets (of is
#    er iets te laat), dan sturen we één versleuteld berichtje naar elk abonnement.
# 3. De service worker op de telefoon (frontend/public/sw.js) toont het als melding.
#
# Om te bewijzen dat de berichten van ons komen, ondertekenen we ze met een sleutelpaar
# (VAPID). Dat maken we de eerste keer zelf aan en bewaren we in de database, zodat je niets
# hoeft in te stellen. Verandert het sleutelpaar, dan moet elk apparaat opnieuw aanmelden.

instellingen_col = db["instellingen"]
abonnementen_col = db["push_abonnementen"]

TIJDZONE = ZoneInfo("Europe/Amsterdam")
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
    """Stuur een melding naar alle aangemelde apparaten. Verlopen abonnementen ruimen we op."""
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


def vandaag() -> "datetime.date":
    return datetime.now(TIJDZONE).date()


def taken_voor_vandaag() -> list[dict]:
    """Taken die vandaag moeten of te laat zijn (datum in Nederlandse tijd), met apparaatnaam."""
    dag = vandaag()
    namen = {a["_id"]: a["name"] for a in assets_col.find({"archivedAt": None}, {"name": 1})}
    taken = []
    for taak in tasks_col.find({"archivedAt": None, "nextDue": {"$ne": None}}):
        datum = taak["nextDue"].astimezone(TIJDZONE).date()
        if datum <= dag and taak["assetId"] in namen:
            taken.append({"titel": taak["title"], "apparaat": namen[taak["assetId"]], "teLaat": datum < dag})
    return sorted(taken, key=lambda t: (not t["teLaat"], t["titel"]))


def dagelijks_bericht(taken: list[dict]) -> dict:
    """Eén melding voor alles van vandaag: kort genoeg voor een vergrendelscherm."""
    te_laat = [t for t in taken if t["teLaat"]]
    if len(taken) == 1:
        taak = taken[0]
        titel = f"{'Te laat' if taak['teLaat'] else 'Vandaag'}: {taak['titel']}"
        tekst = taak["apparaat"]
    else:
        titel = f"{len(taken)} onderhoudstaken" + (f", {len(te_laat)} te laat" if te_laat else "")
        tekst = ", ".join(f"{t['titel']} ({t['apparaat']})" for t in taken[:4])
        if len(taken) > 4:
            tekst += f" en nog {len(taken) - 4}"
    # tag: een nieuwe dagelijkse melding vervangt die van gisteren in plaats van op te stapelen
    return {"titel": titel, "tekst": tekst, "url": "/", "tag": "dagelijks"}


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


def lasten_voor_vandaag() -> list[dict]:
    """Contracten met iets te melden (opzegdeadline nadert, einddatum), zie lasten.py."""
    uit = []
    for contract in contracts_col.find({"archivedAt": None}):
        for sleutel, tekst in meldingen_voor(contract):
            uit.append({"id": contract["_id"], "sleutel": sleutel, "naam": contract["name"], "tekst": tekst})
    return uit


def lasten_bericht(meldingen: list[dict]) -> dict:
    """Aparte melding (eigen tag), zodat hij niet wegvalt achter die van het onderhoud."""
    if len(meldingen) == 1:
        m = meldingen[0]
        titel, tekst = f"{m['naam']}: {m['tekst']}", "Tik om je vaste lasten te bekijken"
    else:
        titel = f"{len(meldingen)} contracten vragen aandacht"
        tekst = ", ".join(f"{m['naam']} ({m['tekst']})" for m in meldingen[:4])
        if len(meldingen) > 4:
            tekst += f" en nog {len(meldingen) - 4}"
    return {"titel": titel, "tekst": tekst, "url": "/financien/lasten", "tag": "lasten"}


def belasting_bericht(dag) -> tuple[str, dict] | None:
    """Begin februari en maart: nog stukken verwacht voor de aangifte? Eén keer per maand."""
    gevonden = herinnering(dag)
    if not gevonden:
        return None
    sleutel, titel, tekst = gevonden
    if sleutel in (instellingen_col.find_one({"_id": "belasting"}) or {}).get("notified", []):
        return None
    return sleutel, {"titel": titel, "tekst": tekst, "url": "/financien/aangifte", "tag": "belasting"}


@router.post("/push/dagelijks")
def dagelijkse_melding(forceer: bool = False):
    """Aangeroepen door Cloud Scheduler, elke ochtend om 08:00.

    Losse meldingen, elk alleen als er iets is: onderhoud (vandaag of te laat), vaste lasten
    (opzegdeadline nadert, contract loopt af) en begin februari/maart de belasting. Al verstuurd vandaag? Dan niet nog eens (Cloud
    Scheduler probeert het opnieuw als een verzoek te lang duurt). forceer=true negeert dat.
    """
    dag = vandaag().isoformat()
    status = instellingen_col.find_one({"_id": "dagelijks"}) or {}
    if status.get("laatsteDatum") == dag and not forceer:
        return {"overgeslagen": "vandaag al verstuurd"}

    taken = taken_voor_vandaag()
    lasten = lasten_voor_vandaag()
    belasting = belasting_bericht(vandaag())
    antwoord = {"taken": len(taken), "lasten": len(lasten), "belasting": int(belasting is not None),
                "verstuurd": 0, "mislukt": 0, "opgeruimd": 0}

    for meldingen, bericht in ((taken, dagelijks_bericht), (lasten, lasten_bericht)):
        if not meldingen:
            continue
        resultaat = stuur_naar_iedereen(bericht(meldingen))
        for veld in ("verstuurd", "mislukt", "opgeruimd"):
            antwoord[veld] += resultaat[veld]
        # Contractmeldingen komen één keer: onthouden welke verstuurd zijn.
        # Niets aangekomen? Dan morgen opnieuw proberen.
        if meldingen is lasten and resultaat["verstuurd"]:
            for m in lasten:
                contracts_col.update_one({"_id": m["id"]}, {"$addToSet": {"notified": m["sleutel"]}})

    if belasting:
        sleutel, bericht = belasting
        resultaat = stuur_naar_iedereen(bericht)
        for veld in ("verstuurd", "mislukt", "opgeruimd"):
            antwoord[veld] += resultaat[veld]
        if resultaat["verstuurd"]:
            instellingen_col.update_one({"_id": "belasting"}, {"$addToSet": {"notified": sleutel}}, upsert=True)

    if taken or lasten or belasting:
        instellingen_col.update_one({"_id": "dagelijks"}, {"$set": {"laatsteDatum": dag}}, upsert=True)
    # In de logs van Cloud Run, zodat je kunt nakijken wat er die ochtend gebeurde
    print(f"Dagelijkse melding: {antwoord}", flush=True)
    return antwoord
