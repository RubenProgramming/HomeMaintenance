from datetime import datetime, timezone

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from kern import backup
from kern.database import db, instellingen_col

router = APIRouter(tags=["Back-up"])


@router.get("/backup/laatste")
def laatste():
    """Wanneer er voor het laatst een back-up is gedownload (None = nog nooit)."""
    return {"laatste": (instellingen_col.find_one({"_id": "backup"}) or {}).get("laatste")}


@router.get("/backup")
def download():
    """Alles in één zip, ook de documenten en foto's. Terugzetten gaat met terugzetten.py.

    Bevat de hele database. Komen er meer huishoudens, dan mag dit niet meer zo in de app zitten.
    """
    def stukjes():
        yield from backup.maak(db)
        # Hier komen we alleen als alles verstuurd is
        instellingen_col.update_one({"_id": "backup"}, {"$set": {"laatste": datetime.now(timezone.utc)}}, upsert=True)

    return StreamingResponse(stukjes(), media_type="application/zip", headers={"Cache-Control": "no-store"})
