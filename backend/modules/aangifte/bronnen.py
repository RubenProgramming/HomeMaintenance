"""Posten die uit een andere module komen: een contract, een loondienst, een eigen onderneming.

Elke module zegt in module.py (bronnen) welke posten er voor een jaar zijn; Aangifte zet ze klaar en houdt ze
bij. Een nieuwe module hoeft hier dus niets te wijzigen. Rekeningen lopen nog via modules/vermogen.

Het bedrag rekent steeds opnieuw mee, tot je zelf iets anders invult (amountOverride): dat gaat dan voor.
Titel, status, notities en documenten zijn altijd van jou.
"""
from pymongo.errors import DuplicateKeyError

from kern.module import Bron, Post
from modules.aangifte.gegevens import bron, met_documenten, tax_items_col
from modules.aangifte.regels import zzp_status, zzp_winst

LEEG = {
    "amount": None, "date": None, "status": "expected", "recurring": False, "periodic": False, "notes": None,
    "documents": [], "previousId": None,
}


def _bronnen() -> list[Bron]:
    from modules import (
        MODULES,  # pas hier: de modules gebruiken zelf ook dit bestand
    )

    return [b for m in MODULES for b in m.bronnen]


def haal_op(jaar: int, huidig_jaar: int) -> None:
    """Alle posten van andere modules voor `jaar` klaarzetten en bijwerken."""
    if jaar > huidig_jaar:
        return
    for soort in _bronnen():
        posten = soort.posten(jaar)
        for post in posten:
            _verwerk(soort.soort, post, jaar, enige=len(posten) == 1)
        _ruim_op(soort.soort, jaar, [p.id for p in posten])


def _verwerk(soort: str, nieuw: Post, jaar: int, enige: bool) -> None:
    zoek = {"year": jaar, **bron(soort, nieuw.id)}
    post = tax_items_col.find_one(zoek)
    if not post:
        if not nieuw.klaarzetten:
            return
        post = _neem_over(soort, nieuw, jaar, enige) or _maak(soort, nieuw, jaar)
        if not post:
            return  # tegelijk door een ander verzoek gemaakt
    if nieuw.bedrag is not None:
        _volg_bedrag(post, nieuw)
    elif nieuw.nieuw.get("income") == "business":
        _volg_onderneming(post, nieuw)
    elif nieuw.zet:
        tax_items_col.update_one({"_id": post["_id"]}, {"$set": nieuw.zet})


def _maak(soort: str, nieuw: Post, jaar: int) -> dict | None:
    post = {"year": jaar, **LEEG, **nieuw.nieuw, **nieuw.zet, "source": {"type": soort, "id": nieuw.id}}
    if nieuw.bedrag is not None or nieuw.cijfers is not None:
        post["amountOverride"] = False
    try:
        post["_id"] = tax_items_col.insert_one(post).inserted_id
    except DuplicateKeyError:
        return None
    return post


def _zelfde_naam(post: dict, van: str) -> bool:
    naam = van.strip().lower()
    return naam in (post.get("counterparty") or "").lower() or naam in post["title"].lower()


def _neem_over(soort: str, nieuw: Post, jaar: int, enige: bool) -> dict | None:
    """Staat er al een losse post die hiervan is, dan is dat hem: dezelfde naam, of bij een eigen onderneming ook
    de enige als je er maar één hebt. Hij komt voortaan van deze bron en niet meer van vorig jaar (recurring uit):
    na je laatste werkdag houdt hij dan vanzelf op."""
    if not nieuw.herken:
        return None
    onderneming = nieuw.nieuw.get("income") == "business"
    los = list(tax_items_col.find({
        "year": jaar, "kind": nieuw.nieuw["kind"], "source": None, "income": "business" if onderneming else {"$ne": "business"},
    }))
    post = next((p for p in los if _zelfde_naam(p, nieuw.herken)), None)
    if not post and onderneming and enige and len(los) == 1:
        post = los[0]
    if not post:
        return None
    zet = {"source": {"type": soort, "id": nieuw.id}, "recurring": False}
    if onderneming:
        eigen = post.get("business") or {}
        ingevuld = eigen.get("revenue") is not None or eigen.get("costs") is not None
        zelfde = all(eigen.get(veld) == bedrag for veld, bedrag in nieuw.cijfers.items())
        zet["amountOverride"] = ingevuld and not zelfde  # wat je zelf al invulde blijft staan
    try:
        tax_items_col.update_one({"_id": post["_id"]}, {"$set": zet})
    except DuplicateKeyError:
        return None  # tegelijk door een ander verzoek gekoppeld
    return {**post, **zet}


def _volg_bedrag(post: dict, nieuw: Post) -> None:
    tax_items_col.update_one({"_id": post["_id"]}, {"$set": {**nieuw.zet, "calculatedAmount": nieuw.bedrag, "linked": True}})
    tax_items_col.update_one({"_id": post["_id"], "amountOverride": {"$ne": True}}, {"$set": {"amount": nieuw.bedrag}})


def _volg_onderneming(post: dict, nieuw: Post) -> None:
    """Omzet en kosten volgen de losse bedragen bij Inkomen. Staat er dat jaar niets meer in, dan verdwijnt een post
    waar jij niets aan toevoegde."""
    if nieuw.cijfers is None and _onaangeroerd(met_documenten([post])[0]):
        tax_items_col.delete_one({"_id": post["_id"]})
        return
    eigen = post.get("business") or {}
    cijfers = (eigen if post.get("amountOverride") else nieuw.cijfers) or {}
    zet = {
        **nieuw.zet, "calculatedBusiness": nieuw.cijfers,
        "business": {
            "revenue": cijfers.get("revenue"), "costs": cijfers.get("costs"),
            **nieuw.zet["business"], "received": eigen.get("received") or [],
        },
    }
    zet["amount"] = zzp_winst({**post, **zet})
    zet["status"] = zzp_status({**post, **zet}) or post["status"]
    if any(post.get(k) != v for k, v in zet.items()):
        tax_items_col.update_one({"_id": post["_id"]}, {"$set": zet})


def _ruim_op(soort: str, jaar: int, over: list) -> None:
    """Telt een contract niet meer mee, dan verdwijnt de post, tenzij er al documenten bij zitten: dan blijft hij
    staan en rekent het bedrag niet meer mee (linked uit). Zet je het contract later weer aan, dan is het
    dezelfde post."""
    for post in met_documenten(list(tax_items_col.find({"year": jaar, "calculatedAmount": {"$ne": None}, **bron(soort, {"$nin": over})}))):
        if not post["documents"]:
            tax_items_col.delete_one({"_id": post["_id"]})
        elif post.get("linked"):
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"linked": False}})


def _onaangeroerd(post: dict) -> bool:
    """Heb je zelf niets aan deze post toegevoegd? (Met documenten erbij, zie met_documenten.)"""
    cijfers = post.get("business") or {}
    ingevuld = post.get("amount") is not None and post.get("income") != "business"
    return not (post["documents"] or post.get("notes") or post.get("amountOverride") or cijfers.get("received") or ingevuld)


# ---------- Voor de andere modules ----------

def bron_weg(soort: str, van) -> None:
    """De baan of onderneming is verwijderd. Een post waar je zelf iets aan toevoegde blijft staan, los daarvan."""
    for post in met_documenten(list(tax_items_col.find(bron(soort, van)))):
        if _onaangeroerd(post):
            tax_items_col.delete_one({"_id": post["_id"]})
        else:
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"source": None, "calculatedBusiness": None, "amountOverride": False}})


def bedrag_bij_aangifte(soort: str, van, jaar: int) -> int | None:
    return (tax_items_col.find_one({"year": jaar, **bron(soort, van)}, {"amount": 1}) or {}).get("amount")


# ---------- Voor de route ----------

def met_verwachting(posten: list[dict], jaar: int) -> list[dict]:
    """Bij een jaaropgave van een loondienst: het fiscaal loon dat we op grond van het contract verwachten."""
    verwacht = {(b.soort, p.id): p.verwacht for b in _bronnen() for p in b.posten(jaar)}
    for post in posten:
        if source := post.get("source"):
            post["expectedAmount"] = verwacht.get((source["type"], source["id"]))
    return posten


def post_verwijderd(post: dict) -> None:
    """Zorg dat de bron hem niet meteen weer klaarzet."""
    source = post.get("source")
    if not source or (source["type"] == "contract" and not post.get("linked")):
        return
    for soort in _bronnen():
        if soort.soort == source["type"]:
            soort.post_weg(source["id"], post["year"])
