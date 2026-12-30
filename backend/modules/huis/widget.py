"""Wat de widget op je telefoon van het onderhoud laat zien (kern/widget.py regelt wie erbij mag)."""
from fastapi import APIRouter
from pydantic import BaseModel

from kern.lezen import datum
from modules.huis.gegevens import assets_col, tasks_col

router = APIRouter(tags=["Widget"])


class WidgetTaak(BaseModel):
    title: str
    asset: str
    due: str    # JJJJ-MM-DD


@router.get("/widget/onderhoud", response_model=list[WidgetTaak])
def onderhoud():
    """Alle taken, de eerste bovenaan. De telefoon kijkt zelf wat er nu aan de beurt is: dan klopt de widget
    ook nog als hij een dag geen verbinding had."""
    namen = {a["_id"]: a["name"] for a in assets_col.find({"archivedAt": None}, {"name": 1})}
    return [
        {"title": t["title"], "asset": namen[t["assetId"]], "due": datum(t["nextDue"])}
        for t in tasks_col.find({"archivedAt": None, "nextDue": {"$ne": None}}).sort("nextDue", 1)
        if t["assetId"] in namen
    ]
