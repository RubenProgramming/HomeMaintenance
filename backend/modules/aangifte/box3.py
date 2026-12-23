"""Posten van een rekening: bezit en schulden in box 3. Hiermee werkt Vermogen (modules/vermogen/regels.py).

De stand op 1 januari (amount) en op 31 december (box3.endValue) staan niet in de post maar bij de rekening, in
modules/vermogen/standen.py. met_standen vult ze in; schrijf_standen bewaart ze. De rest van de cijfers (rente,
dividend, ...) staat gewoon in de post.
"""
from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from modules.aangifte.gegevens import bron, bron_id, met_documenten, tax_items_col
from modules.vermogen import standen


def _bron(rekening_id: ObjectId) -> dict:
    return {"type": "account", "id": rekening_id}


# ---------- Standen in de post ----------

def met_standen(posten: list[dict]) -> list[dict]:
    """Bij de posten van een rekening de standen erbij; andere posten blijven zoals ze zijn."""
    per_rekening = standen.van(*{r for p in posten if (r := bron_id(p, "account"))})
    uit = []
    for post in posten:
        if rekening := bron_id(post, "account"):
            eind = standen.eind(per_rekening[rekening], post["year"])
            post = {**post, "amount": standen.begin(per_rekening[rekening], post["year"])}
            if post.get("box3") or eind is not None:
                post["box3"] = {**(post.get("box3") or {}), "endValue": eind}
        uit.append(post)
    return uit


def schrijf_standen(post: dict, velden: dict) -> dict:
    """Je wijzigt een post (met de standen erin) bij Aangifte. Gaan er standen om, dan komen die bij de rekening.
    Geeft terug wat er nog in de post zelf moet."""
    rekening = bron_id(post, "account")
    if not rekening:
        return velden
    if velden.get("kind", post["kind"]) != "bank":
        # Hoort straks niet meer bij de rekening: dan houdt hij zijn eigen bedrag
        return {"amount": post.get("amount"), "box3": post.get("box3"), **velden}
    velden = dict(velden)
    # Alleen wat echt anders is: het formulier stuurt altijd alles mee, ook een stand van de dag ernaast
    if "amount" in velden and (bedrag := velden.pop("amount")) != post.get("amount"):
        standen.zet_jaarwisseling(rekening, standen.dag(post["year"], 1, 1), bedrag)
    if "box3" in velden:
        box3 = dict(velden["box3"] or {})
        if (eind := box3.pop("endValue", None)) != (post.get("box3") or {}).get("endValue"):
            standen.zet_jaarwisseling(rekening, standen.dag(post["year"], 12, 31), eind)
        velden["box3"] = box3 or None
    return velden


def neem_standen_over() -> None:
    """Standen die nog in de post staan (van vóór balances, of omdat hij net bij een rekening komt) naar de rekening.
    movedBalances onthoudt wat al over is. Bij elke start, en na het koppelen."""
    for post in list(tax_items_col.find({"source.type": "account"}).sort("year", 1)):
        nu = {"amount": post.get("amount"), "endValue": (post.get("box3") or {}).get("endValue")}
        al = post.get("movedBalances") or {}
        nieuw = {veld: bedrag for veld, bedrag in nu.items() if bedrag is not None and bedrag != al.get(veld)}
        if not nieuw:
            continue
        rekening = bron_id(post, "account")
        if "amount" in nieuw:
            standen.zet(rekening, standen.dag(post["year"], 1, 1), nieuw["amount"])
            if standen.van(rekening)[rekening].get(standen.dag(post["year"] - 1, 12, 31)) == nieuw["amount"]:
                standen.weg(rekening, standen.dag(post["year"] - 1, 12, 31))  # hetzelfde getal: één keer is genoeg
        if "endValue" in nieuw and standen.van(rekening)[rekening].get(standen.dag(post["year"] + 1, 1, 1)) != nieuw["endValue"]:
            standen.zet(rekening, standen.dag(post["year"], 12, 31), nieuw["endValue"])
        tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"movedBalances": nu}})


# ---------- Voor Vermogen ----------

def posten_van(*rekeningen: ObjectId) -> dict[ObjectId, list[dict]]:
    """Per rekening de posten, oudste jaar eerst, met documenten en standen."""
    uit = {r: [] for r in rekeningen}
    if rekeningen:
        for post in met_standen(met_documenten(list(tax_items_col.find(bron("account", {"$in": list(rekeningen)})).sort("year", 1)))):
            uit[bron_id(post, "account")].append(post)
    return uit


def heeft_post(rekening_id: ObjectId, jaar: int | None = None) -> bool:
    zoek = bron("account", rekening_id) | ({} if jaar is None else {"year": jaar})
    return tax_items_col.find_one(zoek, {"_id": 1}) is not None


def rekeningen_in(jaar: int) -> set[ObjectId]:
    """Welke rekeningen dat jaar al een post hebben."""
    return set(tax_items_col.distinct("source.id", {"year": jaar, "source.type": "account"}))


def maak_post(rekening_id: ObjectId, jaar: int, velden: dict) -> None:
    """De post van deze rekening in dit belastingjaar, als hij er nog niet is."""
    if heeft_post(rekening_id, jaar):
        return
    vorige = tax_items_col.find_one({"year": jaar - 1, **bron("account", rekening_id)}, {"_id": 1})
    post = {
        "year": jaar, "kind": "bank", "amount": None, "date": None, "status": "expected", "periodic": False,
        "notes": None, "documents": [], "previousId": vorige["_id"] if vorige else None, "source": _bron(rekening_id), **velden,
    }
    try:
        tax_items_col.insert_one(post)
    except DuplicateKeyError:
        return  # tegelijk door een ander verzoek gemaakt
    # De post van het jaar erna hoort hierbij, zodat zet_klaar er geen tweede naast zet
    tax_items_col.update_one(
        {"year": jaar + 1, "previousId": None, **bron("account", rekening_id)}, {"$set": {"previousId": post["_id"]}}
    )


def losse_posten() -> list[dict]:
    """Bezit en schulden zonder rekening, oudste jaar eerst. Die uit Vaste lasten horen bij hun contract."""
    return list(tax_items_col.find({"kind": "bank", "source": None}).sort("year", 1))


def nog_los(post_id: ObjectId) -> bool:
    return tax_items_col.find_one({"_id": post_id, "kind": "bank", "source": None}, {"_id": 1}) is not None


def rekening_van(post: dict) -> ObjectId | None:
    return bron_id(post, "account")


def rekening_van_vorig_jaar(post: dict) -> ObjectId | None:
    vorige = tax_items_col.find_one({"_id": post["previousId"]}, {"source": 1}) if post.get("previousId") else None
    return bron_id(vorige or {}, "account")


def koppel(post_id: ObjectId, rekening_id: ObjectId) -> bool:
    try:
        gelukt = tax_items_col.update_one({"_id": post_id, "source": None}, {"$set": {"source": _bron(rekening_id)}}).matched_count
    except DuplicateKeyError:
        return False  # die rekening heeft dit jaar al een post
    return bool(gelukt)


def maak_los(post: dict) -> None:
    """De post is geen bezit of schuld meer."""
    if bron_id(post, "account"):
        tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"source": None, "movedBalances": None}})


def wijzig(post_id: ObjectId, velden: dict) -> None:
    tax_items_col.update_one({"_id": post_id}, {"$set": velden})


def zet_gegevens(post: dict, nummer: str | None, velden: dict) -> None:
    """Bank, soort en rekeningnummer van de rekening overnemen."""
    box3 = {k: v for k, v in (post.get("box3") or {}).items() if k != "endValue"}
    wijzig(post["_id"], {**velden, "box3": {**box3, "accountNumber": nummer}})


def verwijder(post_id: ObjectId) -> None:
    tax_items_col.delete_one({"_id": post_id})


def verwijder_van(rekening_id: ObjectId) -> None:
    tax_items_col.delete_many(bron("account", rekening_id))


def vervang(weg_id: ObjectId, blijft_id: ObjectId) -> None:
    """Twee posten voor hetzelfde: de ene gaat op in de andere."""
    tax_items_col.update_many({"previousId": weg_id}, {"$set": {"previousId": blijft_id}})
    verwijder(weg_id)


def verhuis(van: ObjectId, naar: ObjectId) -> None:
    tax_items_col.update_many(bron("account", van), {"$set": {"source": _bron(naar)}})


def heeft_cijfers(post: dict) -> bool:
    """Documenten of jaarcijfers (rente, dividend, ...): niet zomaar weggooien."""
    extra = {k: v for k, v in (post.get("box3") or {}).items() if k not in ("accountNumber", "endValue")}
    return bool(post.get("documents")) or any(v is not None for v in extra.values())


def is_leeg(post: dict) -> bool:
    return post.get("amount") is None and (post.get("box3") or {}).get("endValue") is None and not heeft_cijfers(post)
