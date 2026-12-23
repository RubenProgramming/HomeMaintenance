"""Van wie een gegeven is. Dit is de enige plek die dat bewaakt.

Elk verzoek hoort bij één persoon in één huishouden (main.py zet dat klaar met `als`). Een verzameling van een module is
een EigenVerzameling: die zoekt, wijzigt en verwijdert vanzelf alleen binnen dat huishouden, en zet het
huishouden bij alles wat erbij komt. Een module hoeft er dus niet aan te denken en kan het niet vergeten.

Er zijn twee soorten verzamelingen:
- van het huishouden: apparaten, onderhoud. Iedereen in huis ziet en wijzigt hetzelfde.
- persoonlijk (persoonlijk=True): alles over geld. Dat is van één persoon, en je ziet alleen dat van jezelf.
  Deel je er iets van (shared), dan komt een ander er alleen via kern/delen.py bij.

Zonder persoon doet een verzameling niets: dan volgt een fout, en nooit de gegevens van iedereen.
"""
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Iterator

from bson import ObjectId
from gridfs import GridFSBucket
from gridfs.errors import NoFile
from pymongo.collection import Collection

VELD = "householdId"
EIGENAAR = "ownerId"  # alleen bij persoonlijke gegevens
GEDEELD = "shared"    # de eigenaar deelt dit met het huishouden

_huidig: ContextVar[ObjectId | None] = ContextVar("huishouden", default=None)
_kijker: ContextVar[ObjectId | None] = ContextVar("kijker", default=None)    # wie er is ingelogd
_persoon: ContextVar[ObjectId | None] = ContextVar("persoon", default=None)  # over wiens gegevens het gaat


class GeenHuishouden(RuntimeError):
    """Er wordt iets uit de database gevraagd zonder dat bekend is voor welk huishouden."""


@contextmanager
def als(huishouden: ObjectId, persoon: ObjectId) -> Iterator[None]:
    """Alles hierbinnen gebeurt door deze persoon, in dit huishouden."""
    vorige = _huidig.set(huishouden), _kijker.set(persoon), _persoon.set(persoon)
    try:
        yield
    finally:
        for var, token in zip((_huidig, _kijker, _persoon), vorige):
            var.reset(token)


@contextmanager
def namens(persoon: ObjectId) -> Iterator[None]:
    """Hierbinnen gaat het over de gegevens van een ander in huis. Alleen voor kern/delen.py: die kijkt
    eerst of het gedeeld is."""
    vorige = _persoon.set(persoon)
    try:
        yield
    finally:
        _persoon.reset(vorige)


def ga_namens(persoon: ObjectId) -> None:
    """Als namens(), maar tot het einde van het verzoek."""
    _persoon.set(persoon)


def persoon() -> ObjectId:
    """Over wiens gegevens het gaat."""
    return _verplicht(_persoon)


def kijker() -> ObjectId:
    """Wie er is ingelogd."""
    return _verplicht(_kijker)


def huidig() -> ObjectId:
    return _verplicht(_huidig)


def _verplicht(var: ContextVar) -> ObjectId:
    waarde = var.get()
    if waarde is None:
        raise GeenHuishouden("Niet bekend om wie het gaat; gebruik kern.huishouden.als")
    return waarde


def _van(persoonlijk: bool) -> dict:
    """De velden die zeggen van wie iets is."""
    return {VELD: huidig(), EIGENAAR: persoon()} if persoonlijk else {VELD: huidig()}


class EigenVerzameling:
    """Een verzameling van MongoDB, beperkt tot het huidige huishouden, en tot één persoon als hij persoonlijk is.

    Alleen wat hier staat kan. Heb je iets anders nodig (zoals aggregate), voeg het dan hier toe, met het
    huishouden erin. Wat je terugkrijgt bevat het huishouden zelf niet: dat gaat de app niets aan.
    """

    def __init__(self, ruw: Collection, persoonlijk: bool = False, vast: dict | None = None):
        self.ruw = ruw  # de hele verzameling, van iedereen: alleen voor indexen, omzettingen en kern/delen.py
        self.persoonlijk = persoonlijk
        self.vast = vast or {}  # alleen dit deel van de verzameling, zoals {"list": "room"} (kern/labels.py)

    @property
    def name(self) -> str:
        return self.ruw.name

    def _binnen(self, zoek: dict | None) -> dict:
        zoek, van = zoek or {}, {**_van(self.persoonlijk), **self.vast}
        if not self.persoonlijk:
            # Sommige verzamelingen (files, labels) zijn deels van het huis en deels van één persoon
            van[EIGENAAR] = None
        if van.keys() & zoek.keys():
            raise ValueError(f"{' en '.join(van)} vult de verzameling zelf in")
        return {**zoek, **van}

    def find(self, zoek: dict | None = None, projection: dict | None = None, **opties):
        return self.ruw.find(self._binnen(zoek), self._zonder(projection), **opties)

    def find_one(self, zoek: dict | None = None, projection: dict | None = None, **opties) -> dict | None:
        return self.ruw.find_one(self._binnen(zoek), self._zonder(projection), **opties)

    def count_documents(self, zoek: dict, **opties) -> int:
        return self.ruw.count_documents(self._binnen(zoek), **opties)

    def distinct(self, veld: str, zoek: dict | None = None, **opties) -> list:
        return self.ruw.distinct(veld, self._binnen(zoek), **opties)

    def insert_one(self, doc: dict, **opties):
        resultaat = self.ruw.insert_one({**doc, **self._erbij()}, **opties)
        doc["_id"] = resultaat.inserted_id  # zoals pymongo dat zelf ook doet
        return resultaat

    def insert_many(self, docs: list[dict], **opties):
        erbij = self._erbij()
        return self.ruw.insert_many([{**doc, **erbij} for doc in docs], **opties)

    # upsert mag, bij persoonlijke verzamelingen: MongoDB neemt van wie het is uit de zoekvraag over
    def update_one(self, zoek: dict, wijziging, **opties):
        return self.ruw.update_one(self._binnen(zoek), wijziging, **opties)

    def update_many(self, zoek: dict, wijziging, **opties):
        return self.ruw.update_many(self._binnen(zoek), wijziging, **opties)

    def delete_one(self, zoek: dict, **opties):
        return self.ruw.delete_one(self._binnen(zoek), **opties)

    def delete_many(self, zoek: dict, **opties):
        return self.ruw.delete_many(self._binnen(zoek), **opties)

    def _erbij(self) -> dict:
        return {**_van(self.persoonlijk), **self.vast}

    @staticmethod
    def _zonder(projection: dict | None) -> dict:
        """Het huishouden weglaten, behalve als er al gekozen is welke velden mee moeten."""
        if projection and any(v for k, v in projection.items() if k != "_id"):
            return projection
        if projection == {"_id": 1}:
            return projection
        return {**(projection or {}), VELD: 0}


class EigenOpslag:
    """Bestanden (GridFS), met dezelfde regels. Van wie het is staat in metadata."""

    def __init__(self, db, naam: str, persoonlijk: bool = False):
        self.naam = naam
        self.persoonlijk = persoonlijk
        self.files = db[f"{naam}.files"]
        self._ruw = GridFSBucket(db, bucket_name=naam)

    def find(self, zoek: dict | None = None, **opties):
        return self._ruw.find({**(zoek or {}), **self._binnen()}, **opties)

    def upload_from_stream(self, naam: str, data, metadata: dict | None = None) -> ObjectId:
        return self._ruw.upload_from_stream(naam, data, metadata={**(metadata or {}), **_van(self.persoonlijk)})

    def open_download_stream(self, file_id):
        self._controleer(file_id)
        return self._ruw.open_download_stream(file_id)

    def delete(self, file_id) -> None:
        self._controleer(file_id)
        self._ruw.delete(file_id)

    def _controleer(self, file_id) -> None:
        if self.files.find_one({"_id": file_id, **self._binnen()}, {"_id": 1}) is None:
            raise NoFile(f"Geen bestand {file_id} van deze persoon")

    def _binnen(self) -> dict:
        return {f"metadata.{veld}": wie for veld, wie in _van(self.persoonlijk).items()}
