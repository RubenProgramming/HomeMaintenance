from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from kern import backup, instellingen
from kern.database import db, huishoudens_col

router = APIRouter(tags=["Back-up"])


@router.get("/backup/laatste")
def laatste():
    """Wanneer er voor het laatst een back-up is gedownload (None = nog nooit)."""
    return {"laatste": instellingen.lees("backup").get("laatste")}


@router.get("/backup")
def download():
    """Alles in één zip, ook de documenten en foto's. Terugzetten gaat met terugzetten.py.

    Bevat de hele database. Zijn er meer huishoudens, dan zou je ook de gegevens van een ander krijgen.
    """
    if huishoudens_col.count_documents({}, limit=2) > 1:
        raise HTTPException(status_code=403, detail="Een back-up maken kan nog niet met meer dan één huishouden")

    def stukjes():
        yield from backup.maak(db)
        # Hier komen we alleen als alles verstuurd is
        instellingen.wijzig("backup", {"$set": {"laatste": datetime.now(timezone.utc)}})

    return StreamingResponse(stukjes(), media_type="application/zip", headers={"Cache-Control": "no-store"})
