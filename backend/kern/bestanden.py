"""Bestanden: uploads controleren, bewaren, teruggeven en opruimen.

De inhoud staat in een opslag (GridFS). Wat we ervan weten staat in de verzameling `files`, met hetzelfde _id:
    owner {type, id}      waar het bij hoort, zoals {"type": "contract", "id": ...}
    part                  welk onderdeel daarvan, zoals één contract bij een loondienst
    kind                  soort, zoals "warranty"
    filename, contentType, size, pages, uploadedAt
    storage               de naam van de opslag waar de inhoud staat
    extracted             wat Claude eruit las
    details               wat alleen bij deze soort hoort, zoals de taal van een handleiding
Zo is er één lijst van alle bestanden, en hoeft een module alleen een Bijlagen aan te maken.
"""
from collections.abc import Iterable
from datetime import datetime, timezone
from urllib.parse import quote

from bson import ObjectId
from fastapi import HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from gridfs.errors import NoFile

from kern.database import eigen_bestanden_col, huis_bestanden_col
from kern.huishouden import EIGENAAR, VELD, EigenOpslag

MAX_BYTES = 30 * 1024 * 1024        # Cloud Run neemt verzoeken tot 32 MB aan

# Wat je kunt bewaren: PDF, of een foto/schermafbeelding (herkend aan de eerste bytes,
# niet aan wat de browser zegt)
SOORTEN_BESTAND = [
    (b"%PDF", "application/pdf"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
]


def soort_bestand(data: bytes) -> str:
    for begin, soort in SOORTEN_BESTAND:
        if data.startswith(begin):
            return soort
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    raise HTTPException(status_code=422, detail="Kies een PDF of een foto (JPG, PNG of WebP)")


def lees_upload(bestand: UploadFile) -> tuple[bytes, str]:
    """Een PDF of foto van hoogstens 30 MB: (inhoud, content-type)."""
    data = lees(bestand)
    return data, soort_bestand(data)


def lees_pdf_upload(bestand: UploadFile) -> bytes:
    data = lees(bestand)
    if not data.startswith(b"%PDF"):
        raise HTTPException(status_code=422, detail="Dit is geen PDF")
    return data


def lees(bestand: UploadFile) -> bytes:
    """De inhoud, hoogstens 30 MB."""
    data = bestand.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Dit bestand is groter dan 30 MB")
    return data


FILES_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["owner", "storage", "filename", "contentType", "size", "uploadedAt"],
        "properties": {
            "owner": {
                "bsonType": "object",
                "required": ["type", "id"],
                "properties": {"type": {"bsonType": "string"}, "id": {"bsonType": "objectId"}},
            },
            "part": {"bsonType": ["string", "null"]},
            "kind": {"bsonType": ["string", "null"]},
            "filename": {"bsonType": "string"},
            "contentType": {"bsonType": "string"},
            "size": {"bsonType": ["int", "long"], "minimum": 0},
            "pages": {"bsonType": ["int", "long", "null"]},
            "storage": {"bsonType": "string"},
            "uploadedAt": {"bsonType": "date"},
            "extracted": {"bsonType": ["object", "null"]},
            "details": {"bsonType": ["object", "null"]},
        },
    }
}


def _voor_de_app(bestand: dict) -> dict:
    """Zoals een module het teruggeeft (modellen als ContractDocument en Manual kiezen eruit wat ze nodig hebben)."""
    return {
        "fileId": bestand["_id"], "suggestions": bestand.get("extracted"),
        **{veld: bestand.get(veld) for veld in ("part", "kind", "filename", "contentType", "size", "pages", "uploadedAt")},
        **(bestand.get("details") or {}),
    }


class Bijlagen:
    """De bestanden bij één soort ding, zoals de documenten bij contracten."""

    def __init__(self, soort: str, opslag: EigenOpslag):
        self.soort = soort
        self.opslag = opslag
        self.col = eigen_bestanden_col if opslag.persoonlijk else huis_bestanden_col

    def _zoek(self, *ids: ObjectId) -> dict:
        return {"owner.type": self.soort, "owner.id": {"$in": list(ids)}, "storage": self.opslag.naam}

    def van(self, *ids: ObjectId) -> dict[ObjectId, list[dict]]:
        """Per ding de bestanden, oudste eerst. Zonder bestanden: een lege lijst."""
        uit = {i: [] for i in ids}
        if ids:
            for bestand in self.col.find(self._zoek(*ids)).sort([("uploadedAt", 1), ("_id", 1)]):
                uit[bestand["owner"]["id"]].append(_voor_de_app(bestand))
        return uit

    def een(self, van: ObjectId, part: str | None = None) -> dict | None:
        """Voor dingen met hoogstens één document: dat document."""
        return next((b for b in reversed(self.van(van)[van]) if b["part"] == part), None)

    def vind(self, van: ObjectId, file_id: ObjectId) -> dict | None:
        return next((b for b in self.van(van)[van] if b["fileId"] == file_id), None)

    def op_id(self, file_id: ObjectId) -> dict | None:
        """Voor een adres met alleen het bestand erin."""
        bestand = self.col.find_one({"_id": file_id, "owner.type": self.soort, "storage": self.opslag.naam})
        return _voor_de_app(bestand) if bestand else None

    def bewaar(self, van: ObjectId, naam: str, data: bytes, content_type: str, *, kind: str | None = None,
               part: str | None = None, pages: int | None = None, details: dict | None = None) -> dict:
        naam = naam[:200]
        file_id = self.opslag.upload_from_stream(naam, data, metadata={"contentType": content_type})
        bestand = {
            "_id": file_id, "owner": {"type": self.soort, "id": van}, "part": part, "kind": kind,
            "filename": naam, "contentType": content_type, "size": len(data), "pages": pages,
            "storage": self.opslag.naam, "uploadedAt": datetime.now(timezone.utc), "extracted": None, "details": details,
        }
        self.col.insert_one(bestand)
        return _voor_de_app(bestand)

    def vervang(self, van: ObjectId, naam: str, data: bytes, content_type: str, *, part: str | None = None, **wat) -> dict:
        """Bewaren in plaats van wat er stond. Het oude gaat pas weg als het nieuwe er staat."""
        oud = [b["fileId"] for b in self.van(van)[van] if b["part"] == part]
        nieuw = self.bewaar(van, naam, data, content_type, part=part, **wat)
        for file_id in oud:
            self.weg(file_id)
        return nieuw

    def zet_soort(self, van: ObjectId, file_id: ObjectId, kind: str) -> bool:
        return bool(self.col.update_one({**self._zoek(van), "_id": file_id}, {"$set": {"kind": kind}}).matched_count)

    def onthoud_gelezen(self, file_id: ObjectId, gegevens: dict) -> None:
        self.col.update_one({"_id": file_id}, {"$set": {"extracted": gegevens}})

    def lees(self, file_id: ObjectId) -> bytes:
        return self.opslag.open_download_stream(file_id).read()

    def stuur(self, bestand: dict, bewaren: str = "private, max-age=604800") -> StreamingResponse:
        """Het bestand als antwoord. bewaren: hoe lang de browser het mag onthouden."""
        try:
            stroom = self.opslag.open_download_stream(bestand["fileId"])
        except NoFile:
            raise HTTPException(status_code=404, detail="Bestand niet gevonden")
        return StreamingResponse(
            iter(lambda: stroom.read(256 * 1024), b""),
            media_type=bestand["contentType"],
            headers={
                "Content-Length": str(stroom.length),
                # filename*: zo komen namen met é of spaties goed mee als je het bestand bewaart
                "Content-Disposition": f"inline; filename*=UTF-8''{quote(bestand['filename'])}",
                # Elke nieuwe upload heeft een ander fileId
                "ETag": f'"{bestand["fileId"]}"',
                "Cache-Control": bewaren,
                "X-Content-Type-Options": "nosniff",
            },
        )

    def weg(self, file_id: ObjectId) -> None:
        """Eén bestand weggooien; al weg is ook goed."""
        self.col.delete_one({"_id": file_id})
        try:
            self.opslag.delete(file_id)
        except NoFile:
            pass

    def alles_weg(self, *ids: ObjectId) -> None:
        """Alle bestanden van deze dingen, als het ding zelf ook weggaat."""
        for bestanden in self.van(*ids).values():
            for bestand in bestanden:
                self.weg(bestand["fileId"])

    def neem_over(self, oud: Iterable[tuple[ObjectId, dict]]) -> None:
        """Bij het opstarten: gegevens die nog in het ding zelf staan (van vóór `files`) in de lijst zetten.
        oud: (id van het ding, wat er stond). Wat er al staat blijft zo, en wat intussen is verwijderd komt niet
        terug. Dat mag dus vaker; zo komt ook mee wat de vorige versie van de app tijdens een update nog bewaarde."""
        for van, was in oud:
            inhoud = self.opslag.files.find_one({"_id": was["fileId"]})
            if not inhoud:
                continue
            meta = inhoud.get("metadata") or {}
            self.col.ruw.update_one({"_id": was["fileId"]}, {"$setOnInsert": {
                "owner": {"type": self.soort, "id": van}, "part": was.get("part"), "kind": was.get("kind"),
                "filename": was.get("filename") or inhoud.get("filename") or "bestand",
                "contentType": was.get("contentType") or meta.get("contentType") or "application/pdf",
                "size": inhoud["length"], "pages": was.get("pages"), "storage": self.opslag.naam,
                "uploadedAt": was.get("uploadedAt") or inhoud["uploadDate"], "extracted": was.get("suggestions"),
                "details": was.get("details"),
                **{veld: meta[veld] for veld in (VELD, EIGENAAR) if veld in meta},
            }}, upsert=True)
