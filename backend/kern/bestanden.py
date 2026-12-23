"""Bestanden bewaren (GridFS): uploads controleren, teruggeven en opruimen."""
from fastapi import HTTPException, UploadFile
from gridfs.errors import NoFile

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


def weg(opslag, file_id) -> None:
    """Bestand uit de opslag (GridFS-bucket) halen; al weg is ook goed."""
    try:
        opslag.delete(file_id)
    except NoFile:
        pass
