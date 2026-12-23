"""Vermogen: rekeningen, beleggingen, bezit en schulden, met hun standen door de tijd.

Eén rekening (accounts) is één ding dat je hebt. Al zijn standen staan in balances (standen.py). Telt hij mee in
box 3, dan staat hij ook elk jaar bij Aangifte: die post laat de stand op 1 januari en 31 december zien, en je kunt
hem op beide plekken wijzigen.
"""
import re
from datetime import datetime

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from kern.database import NAAM_COLLATIE
from kern.datum import vandaag
from kern.delen import zichtbaar
from modules.aangifte import box3
from modules.aangifte.regels import zet_klaar
from modules.lasten.rekeningen import aantal_lopend, andere_rekening
from modules.vermogen import standen as alle_standen
from modules.vermogen.gegevens import accounts_col
from modules.vermogen.standen import dag

# Soort rekening → type in box 3 (asset van de post). None = hoort niet in box 3.
SOORTEN = {
    "payment": "bank", "savings": "bank", "investment": "investment", "debt": "debt",
    "crypto": "other", "lent": "other", "property": "other", "other": "other",
    "home": None, "mortgage": None, "pension": None,
}
SCHULDEN = {"debt", "mortgage"}
# Bij een post uit Aangifte: de soort rekening die erbij hoort
SOORT_VAN_POST = {"bank": "payment", "investment": "investment", "other": "other", "debt": "debt"}


def soort(rekening: dict) -> str:
    return rekening.get("type") or "payment"  # rekeningen van voor Vermogen waren er voor vaste lasten


def box3_type(rekening: dict) -> str | None:
    return SOORTEN[soort(rekening)]


def _nu() -> datetime:
    d = vandaag()
    return dag(d.year, d.month, d.day)


def _posten(rekening: dict) -> list[dict]:
    return box3.posten_van(rekening["_id"])[rekening["_id"]]


# ---------- Bestaande posten koppelen ----------

def _naam_uit_titel(titel: str) -> str:
    """ "Jaaroverzicht spaarrekening" → "Spaarrekening" """
    kort = re.sub(r"^jaar(overzicht|opgave)\s+", "", titel.strip(), flags=re.IGNORECASE)
    return (kort[:1].upper() + kort[1:])[:60].strip()


def _cijfers(nummer: str | None) -> str:
    return re.sub(r"[^0-9A-Z]", "", (nummer or "").upper())


def _bestaande_rekening(post: dict, naam: str) -> dict | None:
    """De rekening waar deze post over gaat: zelfde nummer, anders dezelfde laatste 4 cijfers, anders
    dezelfde naam. Bij twijfel (meer dan één) geen: liever een rekening te veel dan cijfers bij de verkeerde."""
    type_ = post.get("asset") or "bank"
    bezet = box3.rekeningen_in(post["year"])
    kan = [r for r in accounts_col.find() if box3_type(r) == type_ and r["_id"] not in bezet]
    nummer = _cijfers((post.get("box3") or {}).get("accountNumber"))
    namen = {naam.lower(), post["title"].strip().lower()}
    regels = [
        lambda r: nummer and _cijfers(r.get("number")) == nummer,
        lambda r: nummer and not r.get("number") and r.get("last4") and nummer.endswith(r["last4"]),
        lambda r: r["name"].strip().lower() in namen
        and not (nummer and r.get("number") and _cijfers(r["number"]) != nummer),
    ]
    for regel in regels:
        gevonden = [r for r in kan if regel(r)]
        if gevonden:
            return gevonden[0] if len(gevonden) == 1 else None
    return None


def vrije_naam(naam: str, bank: str | None = None) -> str:
    opties = [naam] + ([f"{naam} ({bank})"[:60]] if bank else []) + [f"{naam[:56]} {n}" for n in range(2, 100)]
    for optie in opties:
        if not accounts_col.find_one({"name": optie}, collation=NAAM_COLLATIE):
            return optie
    raise HTTPException(status_code=409, detail=f"Rekening '{naam}' bestaat al")


def volgorde() -> int:
    laatste = accounts_col.find_one(sort=[("order", -1)])
    return (laatste["order"] + 1) if laatste else 0


def koppel_posten() -> None:
    """Elke box 3-post bij Aangifte hoort bij een rekening. Posten zonder (van voor Vermogen, of net
    toegevoegd bij Aangifte) krijgen er een: een bestaande die past, of een nieuwe. Oudste jaar eerst,
    zodat een post de rekening van vorig jaar overneemt. Posten uit Vaste lasten blijven erbuiten."""
    gekoppeld = False
    for post in box3.losse_posten():
        if not box3.nog_los(post["_id"]):
            continue  # intussen door een ander verzoek gekoppeld
        nieuw = False
        rekening_id = box3.rekening_van_vorig_jaar(post)
        naam = _naam_uit_titel(post["title"])
        if not rekening_id and (bestaand := _bestaande_rekening(post, naam)):
            rekening_id = bestaand["_id"]
            _vul_aan(bestaand, post)
        if not rekening_id:
            type_ = SOORT_VAN_POST[post.get("asset") or "bank"]
            if type_ == "payment" and "spaar" in post["title"].lower():
                type_ = "savings"
            # Zelfde id als de post: maken twee verzoeken hem tegelijk aan, dan komt er toch maar één
            rekening_id = post["_id"]
            rekening = {
                "_id": rekening_id, "name": vrije_naam(naam, post.get("counterparty")), "type": type_,
                "order": volgorde(),
            }
            try:
                accounts_col.insert_one(rekening)
            except DuplicateKeyError:
                if not accounts_col.find_one({"_id": rekening_id}):
                    continue  # naam net door een ander verzoek gebruikt: de volgende keer opnieuw
            else:
                nieuw = True
                _vul_aan(rekening, post)
        gelukt = box3.koppel(post["_id"], rekening_id)
        gekoppeld = gekoppeld or gelukt
        if nieuw and not gelukt and not box3.heeft_post(rekening_id):
            accounts_col.delete_one({"_id": rekening_id})  # een ander verzoek was eerder: onze is overbodig
    if gekoppeld:
        box3.neem_standen_over()


def _vul_aan(rekening: dict, post: dict) -> None:
    """Bank en nummer van de post overnemen als de rekening die nog niet heeft."""
    zet = {}
    if not rekening.get("provider") and post.get("counterparty"):
        zet["provider"] = post["counterparty"]
    nummer = (post.get("box3") or {}).get("accountNumber")
    if not rekening.get("number") and nummer:
        zet["number"] = nummer
        if not rekening.get("last4"):
            zet["last4"] = laatste4(nummer)
    if zet:
        accounts_col.update_one({"_id": rekening["_id"]}, {"$set": zet})


def laatste4(nummer: str | None) -> str | None:
    cijfers = _cijfers(nummer)[-4:]
    return cijfers if re.fullmatch(r"[0-9]{4}", cijfers) else None


# ---------- Posten bij Aangifte ----------

def post_voor(rekening: dict, jaar: int) -> None:
    """De post van deze rekening in dit belastingjaar; bestaat hij nog niet, dan komt hij erbij."""
    box3.maak_post(rekening["_id"], jaar, {
        "title": rekening["name"], "counterparty": rekening.get("provider"), "recurring": not rekening.get("closedAt"),
        "asset": box3_type(rekening), "box3": {"accountNumber": rekening.get("number")},
    })


def zorg_voor_post(rekening: dict) -> None:
    """Een rekening die meetelt in box 3 staat bij Aangifte (daarna elk jaar vanzelf, zie zet_klaar)."""
    if box3_type(rekening) and not rekening.get("closedAt") and not box3.heeft_post(rekening["_id"]):
        post_voor(rekening, vandaag().year)


def rekening_gewijzigd(oud: dict, nieuw: dict) -> None:
    """De posten bij Aangifte volgen de rekening: naam, bank, nummer en soort. Opgeheven = volgend jaar
    geen post meer. Hoort hij niet (meer) in box 3, dan verdwijnen de posten."""
    posten = _posten(oud)
    if box3_type(oud) and not box3_type(nieuw):
        _uit_box3(posten)
        return
    for post in posten:
        zet = {"counterparty": nieuw.get("provider"), "asset": box3_type(nieuw)}
        if post["title"] == oud["name"]:
            zet["title"] = nieuw["name"]  # een eigen titel bij Aangifte blijft
        box3.zet_gegevens(post, nieuw.get("number"), zet)
    if oud.get("closedAt") != nieuw.get("closedAt"):
        _opgeheven(nieuw, posten)
    if not box3_type(oud) and box3_type(nieuw):
        for datum in alle_standen.van(nieuw["_id"])[nieuw["_id"]]:
            _post_bij_stand(nieuw, datum)
        zorg_voor_post(nieuw)


def _opgeheven(rekening: dict, posten: list[dict]) -> None:
    dicht = rekening.get("closedAt")
    for post in posten:
        if dicht and post["year"] > dicht.year and post.get("amount") is None and not post.get("documents"):
            box3.verwijder(post["_id"])  # stond al klaar voor na het opheffen
        else:
            box3.wijzig(post["_id"], {"recurring": not dicht})


def _uit_box3(posten: list[dict]) -> None:
    """De standen blijven bij de rekening staan."""
    for post in posten:
        if box3.heeft_cijfers(post):
            box3.wijzig(post["_id"], {"status": "skipped", "recurring": False})
        else:
            box3.verwijder(post["_id"])


def post_gewijzigd(post: dict) -> None:
    """Na wijzigen bij Aangifte: bank, nummer en type gelden ook voor de rekening."""
    if post["kind"] != "bank":
        box3.maak_los(post)
        return
    if not (rekening_id := box3.rekening_van(post)):
        koppel_posten()
        return
    rekening = accounts_col.find_one({"_id": rekening_id})
    if not rekening:
        return
    zet = {}
    if post.get("counterparty") and post["counterparty"] != rekening.get("provider"):
        zet["provider"] = post["counterparty"]
    nummer = (post.get("box3") or {}).get("accountNumber")
    if nummer and nummer != rekening.get("number"):
        zet.update({"number": nummer, "last4": laatste4(nummer)})
    type_ = post.get("asset") or "bank"
    if box3_type(rekening) and type_ != box3_type(rekening):
        zet["type"] = SOORT_VAN_POST[type_]
    if zet:
        accounts_col.update_one({"_id": rekening["_id"]}, {"$set": zet})


# ---------- Standen ----------

def _is_jaarwisseling(datum: datetime) -> bool:
    return (datum.month, datum.day) in ((1, 1), (12, 31))


def _post_bij_stand(rekening: dict, datum: datetime) -> None:
    """Een stand op 1 januari of 31 december hoort in de aangifte van dat jaar. Voor vorig jaar en dit jaar (de
    aangiftes die nog spelen) komt de post er dan meteen bij."""
    if _is_jaarwisseling(datum) and vandaag().year - 1 <= datum.year <= vandaag().year:
        post_voor(rekening, datum.year)


def zet_stand(rekening_id, datum: datetime, bedrag: int) -> None:
    """De stand op een datum."""
    rekening = accounts_col.find_one({"_id": rekening_id})
    datum = dag(datum.year, datum.month, datum.day)
    if datum > _nu():
        raise HTTPException(status_code=422, detail="Kies een datum tot en met vandaag")
    if box3_type(rekening) and _is_jaarwisseling(datum):
        alle_standen.zet_jaarwisseling(rekening_id, datum, bedrag)
        _post_bij_stand(rekening, datum)
    else:
        alle_standen.zet(rekening_id, datum, bedrag)
    zorg_voor_post(rekening)


def _in_post(datum: datetime, jaren: set[int]) -> bool:
    return _is_jaarwisseling(datum) and datum.year in jaren


def standen(eigen: alle_standen.Standen, posten: list[dict]) -> list[dict]:
    """Alle bekende standen, oudste eerst: [{date, amount}]. Staat een rekening bij Aangifte, dan is de stand op
    31 december die van 1 januari erna."""
    jaren, uit = {p["year"] for p in posten}, dict(eigen)
    for datum, bedrag in eigen.items():
        erna = dag(datum.year + 1, 1, 1)
        if datum.month == 12 and _in_post(datum, jaren) and (erna in eigen or erna.year in jaren):
            del uit[datum]
            uit.setdefault(erna, bedrag)
    return [{"date": d, "amount": uit[d]} for d in sorted(uit)]


def tussendoor(eigen: alle_standen.Standen, posten: list[dict]) -> list[dict]:
    """De standen die niet in een post bij Aangifte staan."""
    jaren = {p["year"] for p in posten}
    return [{"date": d, "amount": bedrag} for d, bedrag in eigen.items() if not _in_post(d, jaren)]


def verwijder_stand(rekening: dict, datum: str) -> None:
    """Een tussentijdse stand weg (datum als 2026-06-30)."""
    eigen = alle_standen.van(rekening["_id"])[rekening["_id"]]
    alle_standen.weg(
        rekening["_id"], *(s["date"] for s in tussendoor(eigen, _posten(rekening)) if s["date"].strftime("%Y-%m-%d") == datum)
    )


def stand_op(lijst: list[dict], datum: datetime) -> dict | None:
    """De laatst bekende stand op die datum."""
    return next((s for s in reversed(lijst) if s["date"] <= datum), None)


def _optellen(rekeningen: list[dict], datum: datetime) -> dict:
    """Bezit min schulden op een datum; missing = rekeningen waarvan de stand toen niet bekend is."""
    bezit = schuld = 0
    mist = []
    for r in rekeningen:
        if r.get("closedAt") and r["closedAt"] <= datum:
            continue
        stand = stand_op(r["standen"], datum)
        if stand is None:
            mist.append(r["name"])
        elif r["type"] in SCHULDEN:
            schuld += stand["amount"]
        else:
            bezit += stand["amount"]
    return {"assets": bezit, "debts": schuld, "total": bezit - schuld, "missing": mist}


def _met_standen() -> list[dict]:
    """De rekeningen van één persoon, met hun standen."""
    nu = _nu()
    koppel_posten()
    zet_klaar(nu.year, nu.year)
    rekeningen = list(accounts_col.find().sort("order", 1))
    ids = [r["_id"] for r in rekeningen]
    per_rekening, posten_van = alle_standen.van(*ids), box3.posten_van(*ids)
    for r in rekeningen:
        posten = posten_van[r["_id"]]
        r["type"] = soort(r)
        eigen = per_rekening[r["_id"]]
        r["standen"] = standen(eigen, posten)
        laatste = stand_op(r["standen"], nu)
        r.update({
            "contractCount": aantal_lopend(r["_id"]),
            "balances": tussendoor(eigen, posten),
            "box3": box3_type(r) is not None,
            "current": laatste,
            "years": [
                {"itemId": p["_id"], "year": p["year"], "start": p.get("amount"),
                 "end": (p.get("box3") or {}).get("endValue"), "status": p["status"], "documents": len(p.get("documents") or [])}
                for p in reversed(posten)
            ],
        })
    return rekeningen


def overzicht() -> dict:
    """Alles voor de tab Vermogen: de rekeningen met hun standen, het totaal nu en op elke 1 januari.
    Ook de rekeningen die je huisgenoot met je deelt."""
    nu = _nu()
    rekeningen = zichtbaar(_met_standen)
    jaren = [s["date"].year + (0 if (s["date"].month, s["date"].day) == (1, 1) else 1) for r in rekeningen for s in r["standen"]]
    verloop = [
        {"date": dag(j, 1, 1), **_optellen(rekeningen, dag(j, 1, 1))}
        for j in (range(nu.year, min(jaren) - 1, -1) if jaren else [])
    ]
    return {"now": {"date": nu, **_optellen(rekeningen, nu)}, "accounts": rekeningen, "history": verloop}


# ---------- Samenvoegen en verwijderen ----------

def voeg_samen(van: dict, doel: dict) -> None:
    """van gaat op in doel: contracten, posten en standen verhuizen mee."""
    if van["_id"] == doel["_id"]:
        raise HTTPException(status_code=422, detail="Kies een andere rekening")
    if box3_type(van) != box3_type(doel):
        raise HTTPException(status_code=422, detail="Dit zijn verschillende soorten. Maak de soort eerst gelijk.")
    posten = _posten(van)
    al = {p["year"]: p for p in _posten(doel)}
    dubbel = [p for p in posten if p["year"] in al]
    for post in dubbel:
        # Een leeg klaargezette post mag weg; staan er aan beide kanten cijfers, dan kiezen wij niet
        if not box3.is_leeg(post) and not box3.is_leeg(al[post["year"]]):
            raise HTTPException(
                status_code=409,
                detail=f"Beide hebben cijfers voor {post['year']} bij Aangifte. Verwijder daar eerst de post die niet klopt.",
            )
    for post in dubbel:
        weg, blijft = (post, al[post["year"]]) if box3.is_leeg(post) else (al[post["year"]], post)
        box3.vervang(weg["_id"], blijft["_id"])
    box3.verhuis(van["_id"], doel["_id"])
    andere_rekening(van["_id"], doel["_id"])
    alle_standen.voeg_samen(van["_id"], doel["_id"])
    zet = {}
    for veld in ("provider", "number", "last4", "notes"):
        if not doel.get(veld) and van.get(veld):
            zet[veld] = van[veld]
    if zet:
        accounts_col.update_one({"_id": doel["_id"]}, {"$set": zet})
    accounts_col.delete_one({"_id": van["_id"]})


def verwijder(rekening: dict) -> None:
    """Weg, met de cijfers bij Aangifte. Contracten blijven, zonder rekening. Met documenten erbij niet:
    dan hoort hij bij een aangifte en kun je hem beter opheffen."""
    posten = _posten(rekening)
    if any(p.get("documents") for p in posten):
        raise HTTPException(status_code=409, detail="Bij Aangifte staan documenten van deze rekening. Vul liever een einddatum in, dan blijft dat bewaard.")
    box3.verwijder_van(rekening["_id"])
    andere_rekening(rekening["_id"], None)
    alle_standen.alles_weg(rekening["_id"])
    accounts_col.delete_one({"_id": rekening["_id"]})
