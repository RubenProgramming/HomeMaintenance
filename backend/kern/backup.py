"""Back-up van de hele database, en die weer terugzetten.

Een back-up is een zip met per verzameling een bestand vol BSON, het formaat van MongoDB zelf:
    onderhoud/assets.bson, onderhoud/documenten.chunks.bson, ...
    overzicht.json        datum en het aantal gegevens per verzameling
Alles zit erin, ook de documenten en foto's (GridFS). mongorestore kan de map "onderhoud" ook lezen.

overzicht.json gaat er als laatste in: ontbreekt het, dan is de back-up onderweg afgebroken.

Gebruikt er maar één persoon de app, dan zit de hele database erin. Zijn het er meer, dan krijgt ieder
alleen zijn eigen deel: alles van het huis, en zijn eigen financiën (zie deel()). In overzicht.json staat
dan van wie het is, en terugzetten vervangt ook alleen dat deel.
"""
import json
import zipfile
from datetime import datetime, timezone
from typing import Iterator

import bson
from bson import ObjectId
from bson.codec_options import CodecOptions

from kern.huishouden import EIGENAAR, VELD

HUIS_OPSLAG = ("handleidingen", "bestanden")  # bestanden van het huis; documenten zijn persoonlijk
GEMENGD = ("files", "labels")  # deels van het huis, deels van één persoon (dan staat ownerId erbij)
KERN_EIGEN = ("push_abonnementen", "notifications", "transactions", "insights")  # van de kern, en van één persoon
KERN_HUIS = ("people",)  # van de kern, en van het huishouden
# Waar labels vóór die verzameling stonden. Zo is een oude back-up nog terug te zetten; bij het starten zet de app
# ze over (kern/labels.py). Weghalen als de oude verzamelingen weg zijn.
OUD_HUIS, OUD_EIGEN = ("rooms", "categories"), ("contract_categories",)
MAP = "onderhoud"
OVERZICHT = "overzicht.json"
VERSIE = 1
DEEL = 1024 * 1024            # zoveel bytes per keer versturen
INVOEG_GRENS = 8 * 1024 * 1024  # zoveel bytes per keer terugzetten


class BackupFout(Exception):
    """Deze back-up is niet compleet of niet van deze app."""


class _Doorgeefluik:
    """Een "bestand" waar zipfile in schrijft en waar wij de bytes meteen weer uit halen.

    Zo staat nooit de hele back-up in het geheugen; op Cloud Run is er maar 512 MB, en ook
    tijdelijke bestanden tellen daar mee.
    """

    def __init__(self):
        self.delen = []
        self.grootte = 0

    def write(self, data) -> int:
        self.delen.append(bytes(data))
        self.grootte += len(data)
        return len(data)

    def flush(self):
        pass

    def leeg(self) -> bytes:
        data = b"".join(self.delen)
        self.delen, self.grootte = [], 0
        return data


def verzamelingen(db) -> list[str]:
    return sorted(naam for naam in db.list_collection_names() if not naam.startswith("system."))


def deel(db, huishouden, persoon) -> dict[str, dict]:
    """Per verzameling welke gegevens bij deze persoon horen: het huis, en wat van hemzelf is."""
    from modules import (
        MODULES,  # pas hier: controleren kan ook zonder de rest van de app
    )

    huis, eigen = {VELD: huishouden}, {VELD: huishouden, EIGENAAR: persoon}
    uit = {naam: eigen if naam in m.persoonlijk else huis for m in MODULES for naam in m.schemas}
    uit.update({naam: {VELD: huishouden, EIGENAAR: {"$in": [persoon, None]}} for naam in GEMENGD})
    uit.update({**{naam: huis for naam in OUD_HUIS}, **{naam: eigen for naam in OUD_EIGEN}})
    uit.update({**{naam: eigen for naam in KERN_EIGEN}, **{naam: huis for naam in KERN_HUIS}})
    for opslag, van in {"documenten": eigen, **{naam: huis for naam in HUIS_OPSLAG}}.items():
        uit[f"{opslag}.files"] = {f"metadata.{veld}": wie for veld, wie in van.items()}
        uit[f"{opslag}.chunks"] = {"files_id": {"$in": db[f"{opslag}.files"].distinct("_id", uit[f"{opslag}.files"])}}
    return uit


def maak(db, huishouden=None, persoon=None) -> Iterator[bytes]:
    """De back-up als zip, in stukjes. Met een persoon erbij alleen zijn deel, anders alles."""
    keuze = deel(db, huishouden, persoon) if persoon else {naam: {} for naam in verzamelingen(db)}
    uit = _Doorgeefluik()
    aantallen = {}
    with zipfile.ZipFile(uit, "w", zipfile.ZIP_DEFLATED) as zip_:
        for naam, zoek in sorted(keuze.items()):
            info = zipfile.ZipInfo(f"{MAP}/{naam}.bson", datetime.now().timetuple()[:6])
            # Pdf's en foto's zijn al ingepakt; nog een keer kost alleen tijd
            info.compress_type = zipfile.ZIP_STORED if naam.endswith(".chunks") else zipfile.ZIP_DEFLATED
            aantallen[naam] = 0
            with zip_.open(info, "w", force_zip64=True) as bestand:
                for doc in db[naam].find(zoek):
                    bestand.write(bson.encode(doc))
                    aantallen[naam] += 1
                    if uit.grootte >= DEEL:
                        yield uit.leeg()
        overzicht = {"versie": VERSIE, "gemaakt": datetime.now(timezone.utc).isoformat(), "aantallen": aantallen}
        if persoon:
            overzicht["van"] = {VELD: str(huishouden), EIGENAAR: str(persoon)}
        zip_.writestr(OVERZICHT, json.dumps(overzicht, indent=2))
    yield uit.leeg()


def _documenten(zip_: zipfile.ZipFile, naam: str) -> Iterator[dict]:
    with zip_.open(f"{MAP}/{naam}.bson") as bestand:
        yield from bson.decode_file_iter(bestand, CodecOptions(tz_aware=True))


def controleer(bron) -> dict:
    """Lees de hele back-up door en geef het overzicht. BackupFout als er iets niet klopt."""
    try:
        with zipfile.ZipFile(bron) as zip_:
            if OVERZICHT not in zip_.namelist():
                raise BackupFout("Dit is geen complete back-up van deze app.")
            overzicht = json.loads(zip_.read(OVERZICHT))
            if overzicht.get("versie") != VERSIE:
                raise BackupFout("Deze back-up is gemaakt met een andere versie van de app.")
            for naam, aantal in overzicht["aantallen"].items():
                gevonden = sum(1 for _ in _documenten(zip_, naam))
                if gevonden != aantal:
                    raise BackupFout(f"In '{naam}' zitten {gevonden} gegevens, dat hadden er {aantal} moeten zijn.")
            return overzicht
    except (zipfile.BadZipFile, bson.errors.InvalidBSON, KeyError, json.JSONDecodeError) as fout:
        raise BackupFout("Dit bestand is beschadigd of geen back-up.") from fout


def _eigen_deel(db, van: dict) -> dict[str, dict]:
    huishouden, persoon = ObjectId(van[VELD]), ObjectId(van[EIGENAAR])
    if not db["users"].find_one({"_id": persoon, VELD: huishouden}):
        raise BackupFout("Deze back-up is van iemand die (nu) niet in dit huishouden zit.")
    return deel(db, huishouden, persoon)


def zet_terug(db, bron) -> dict:
    """Vervang de hele database door de back-up, of alleen het deel van één persoon als het zo'n back-up is. Controleert eerst; geeft het aantal per verzameling.

    Verzamelingen worden eerst weggegooid, dus maak daarvoor een back-up van wat er nu staat
    (terugzetten.py doet dat). Indexen en schema's zet de app zelf weer bij het opstarten.
    """
    overzicht = controleer(bron)
    if van := overzicht.get("van"):
        keuze = _eigen_deel(db, van)
        # De bestanden als laatste: aan de lijst daarvan zien we welke stukjes erbij horen
        for naam in sorted(keuze, key=lambda n: n.endswith(".files")):
            db[naam].delete_many(keuze[naam])
    else:
        for naam in verzamelingen(db):
            db.drop_collection(naam)
    with zipfile.ZipFile(bron) as zip_:
        for naam in overzicht["aantallen"]:
            groep, grootte = [], 0
            for doc in _documenten(zip_, naam):
                groep.append(doc)
                grootte += len(bson.encode(doc))
                if grootte >= INVOEG_GRENS:
                    db[naam].insert_many(groep)
                    groep, grootte = [], 0
            if groep:
                db[naam].insert_many(groep)
    keuze = _eigen_deel(db, van) if van else {}
    for naam, aantal in overzicht["aantallen"].items():
        gevonden = db[naam].count_documents(keuze.get(naam, {}))
        if gevonden != aantal:
            raise BackupFout(f"In '{naam}' staan nu {gevonden} gegevens, dat hadden er {aantal} moeten zijn.")
    return overzicht["aantallen"]
