"""Bij welk huishouden een gegeven hoort. Dit is de enige plek die dat bewaakt.

Elk verzoek hoort bij één huishouden (main.py zet dat klaar met `als`). Een verzameling van een module is
een EigenVerzameling: die zoekt, wijzigt en verwijdert vanzelf alleen binnen dat huishouden, en zet het
huishouden bij alles wat erbij komt. Een module hoeft er dus niet aan te denken en kan het niet vergeten.

Zonder huishouden doet een verzameling niets: dan volgt een fout, en nooit de gegevens van iedereen.
"""
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Iterator

from bson import ObjectId
from gridfs import GridFSBucket
from gridfs.errors import NoFile
from pymongo.collection import Collection

VELD = "householdId"

_huidig: ContextVar[ObjectId | None] = ContextVar("huishouden", default=None)


class GeenHuishouden(RuntimeError):
    """Er wordt iets uit de database gevraagd zonder dat bekend is voor welk huishouden."""


@contextmanager
def als(huishouden: ObjectId) -> Iterator[None]:
    """Alles hierbinnen gaat over dit huishouden."""
    vorige = _huidig.set(huishouden)
    try:
        yield
    finally:
        _huidig.reset(vorige)


def huidig() -> ObjectId:
    huishouden = _huidig.get()
    if huishouden is None:
        raise GeenHuishouden("Geen huishouden bekend; gebruik kern.huishouden.als")
    return huishouden


def _binnen(zoek: dict | None, veld: str = VELD) -> dict:
    zoek = zoek or {}
    if veld in zoek:
        raise ValueError(f"{veld} vult de verzameling zelf in")
    return {**zoek, veld: huidig()}


class EigenVerzameling:
    """Een verzameling van MongoDB, beperkt tot het huidige huishouden.

    Alleen wat hier staat kan. Heb je iets anders nodig (zoals aggregate), voeg het dan hier toe, met het
    huishouden erin. Wat je terugkrijgt bevat het huishouden zelf niet: dat gaat de app niets aan.
    """

    def __init__(self, ruw: Collection):
        self.ruw = ruw  # de hele verzameling, van iedereen: alleen voor indexen en omzettingen bij het starten

    @property
    def name(self) -> str:
        return self.ruw.name

    def find(self, zoek: dict | None = None, projection: dict | None = None, **opties):
        return self.ruw.find(_binnen(zoek), self._zonder(projection), **opties)

    def find_one(self, zoek: dict | None = None, projection: dict | None = None, **opties) -> dict | None:
        return self.ruw.find_one(_binnen(zoek), self._zonder(projection), **opties)

    def count_documents(self, zoek: dict, **opties) -> int:
        return self.ruw.count_documents(_binnen(zoek), **opties)

    def distinct(self, veld: str, zoek: dict | None = None, **opties) -> list:
        return self.ruw.distinct(veld, _binnen(zoek), **opties)

    def insert_one(self, doc: dict, **opties):
        resultaat = self.ruw.insert_one({**doc, VELD: huidig()}, **opties)
        doc["_id"] = resultaat.inserted_id  # zoals pymongo dat zelf ook doet
        return resultaat

    def insert_many(self, docs: list[dict], **opties):
        return self.ruw.insert_many([{**doc, VELD: huidig()} for doc in docs], **opties)

    # upsert mag: MongoDB neemt het huishouden uit de zoekvraag over
    def update_one(self, zoek: dict, wijziging, **opties):
        return self.ruw.update_one(_binnen(zoek), wijziging, **opties)

    def update_many(self, zoek: dict, wijziging, **opties):
        return self.ruw.update_many(_binnen(zoek), wijziging, **opties)

    def delete_one(self, zoek: dict, **opties):
        return self.ruw.delete_one(_binnen(zoek), **opties)

    def delete_many(self, zoek: dict, **opties):
        return self.ruw.delete_many(_binnen(zoek), **opties)

    @staticmethod
    def _zonder(projection: dict | None) -> dict:
        """Het huishouden weglaten, behalve als er al gekozen is welke velden mee moeten."""
        if projection and any(v for k, v in projection.items() if k != "_id"):
            return projection
        if projection == {"_id": 1}:
            return projection
        return {**(projection or {}), VELD: 0}


class EigenOpslag:
    """Bestanden (GridFS), beperkt tot het huidige huishouden. Het staat in metadata."""

    def __init__(self, db, naam: str):
        self.naam = naam
        self.files = db[f"{naam}.files"]
        self._ruw = GridFSBucket(db, bucket_name=naam)

    def find(self, zoek: dict | None = None, **opties):
        return self._ruw.find(_binnen(zoek, f"metadata.{VELD}"), **opties)

    def upload_from_stream(self, naam: str, data, metadata: dict | None = None) -> ObjectId:
        return self._ruw.upload_from_stream(naam, data, metadata={**(metadata or {}), VELD: huidig()})

    def open_download_stream(self, file_id):
        self._controleer(file_id)
        return self._ruw.open_download_stream(file_id)

    def delete(self, file_id) -> None:
        self._controleer(file_id)
        self._ruw.delete(file_id)

    def _controleer(self, file_id) -> None:
        if self.files.find_one({"_id": file_id, f"metadata.{VELD}": huidig()}, {"_id": 1}) is None:
            raise NoFile(f"Geen bestand {file_id} in dit huishouden")
