"""Je algemene lijst voor de widget op je telefoon (kern/widget.py regelt wie erbij mag).

Alleen lezen wat nog moet, en er een taak bij zetten. Notities, stappen en andere lijstjes blijven binnen de app.
"""
from bson import ObjectId
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from kern.lezen import datum
from modules.lijstjes.gegevens import todo_lists_col
from modules.lijstjes.regels import zorg_voor_algemene_lijst

router = APIRouter(tags=["Widget"])

MAX_TAKEN = 1000  # lekt een code uit, dan kan niemand de database vol zetten


class WidgetTodo(BaseModel):
    title: str
    due: str | None    # JJJJ-MM-DD


class WidgetLijst(BaseModel):
    name: str
    sort: str          # de widget sorteert zelf, zoals de app (modules/lijstjes/regels.js)
    items: list[WidgetTodo]


class NieuweTodo(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=200)


@router.get("/widget/lijstjes", response_model=WidgetLijst)
def algemene_lijst():
    """Wat er nog open staat, op volgorde van toevoegen."""
    lijst = todo_lists_col.find_one({"main": True}) or {"name": "Algemeen", "items": []}
    return {
        "name": lijst["name"],
        "sort": lijst.get("sort", "newest"),
        "items": [{"title": t["title"], "due": datum(t.get("dueDate"))} for t in lijst["items"] if not t["doneAt"]],
    }


@router.post("/widget/lijstjes", response_model=WidgetTodo, status_code=201)
def toevoegen(todo: NieuweTodo):
    zorg_voor_algemene_lijst()
    taak = {"id": str(ObjectId()), "title": todo.title, "dueDate": None, "notes": None, "doneAt": None, "steps": []}
    vrij = {"main": True, f"items.{MAX_TAKEN - 1}": {"$exists": False}}
    if not todo_lists_col.update_one(vrij, {"$push": {"items": taak}}).matched_count:
        raise HTTPException(status_code=409, detail="Je lijst is vol. Wis eerst afgeronde taken in Mijn huis.")
    return {"title": todo.title, "due": None}
