from datetime import datetime, timezone

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from kern import backup, instellingen
from kern.database import db, leden_col
from kern.huishouden import huidig, kijker

router = APIRouter(tags=["Back-up"])


@router.get("/backup/laatste")
def laatste():
    """Wanneer er voor het laatst een back-up is gedownload (None = nog nooit)."""
    return {"laatste": instellingen.lees("backup").get("laatste")}


@router.get("/backup")
def download():
    """Alles in één zip, ook de documenten en foto's. Terugzetten gaat met terugzetten.py.

    De hele database, of alleen jouw deel als er meer mensen in staan (zie kern/backup.py)."""
    van = (huidig(), kijker()) if leden_col.count_documents({}, limit=2) > 1 else ()

    def stukjes():
        yield from backup.maak(db, *van)
        # Hier komen we alleen als alles verstuurd is
        instellingen.wijzig("backup", {"$set": {"laatste": datetime.now(timezone.utc)}})

    return StreamingResponse(stukjes(), media_type="application/zip", headers={"Cache-Control": "no-store"})
