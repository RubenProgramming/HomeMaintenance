from fastapi import HTTPException
from bson import ObjectId
from dateutil.relativedelta import relativedelta

def bereken_volgende(datum, every, unit):
    if unit in ("days", "weeks", "months", "years"):
        return datum + relativedelta(**{unit: every})
    else:
        raise ValueError(f"Onbekende unit: {unit}")

def parse_object_id(value: str, name: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=422, detail=f"Ongeldig {name}")
    return ObjectId(value)


def find_or_404(collection, query: dict, detail: str) -> dict:
    doc = collection.find_one(query)
    if doc is None:
        raise HTTPException(status_code=404, detail=detail)
    return doc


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
