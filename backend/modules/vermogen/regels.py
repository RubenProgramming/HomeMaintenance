"""Vermogen: rekeningen, beleggingen, bezit en schulden, met hun standen door de tijd.

Eén rekening (accounts) is één ding dat je hebt. Waar een stand staat:
- telt de rekening mee in box 3, dan is de stand op 1 januari (en 31 december) die van de post bij
  Aangifte: één getal, dat je op beide plekken ziet en kunt wijzigen
- alle andere standen (tussendoor, een eigen huis, de hypotheek) staan bij de rekening zelf (balances)
"""
import re
from datetime import datetime, timezone

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from kern.database import NAAM_COLLATIE
from kern.datum import vandaag
from kern.delen import los_in_huis, tel_zichtbaar, zichtbaar
from modules.aangifte.gegevens import bron, bron_id, met_documenten, tax_items_col
from modules.aangifte.regels import schuif_door, zet_klaar
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import lopend_filter
from modules.vermogen.gegevens import accounts_col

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


def _dag(jaar: int, maand: int, dag: int) -> datetime:
    return datetime(jaar, maand, dag, tzinfo=timezone.utc)


def _nu() -> datetime:
    d = vandaag()
    return _dag(d.year, d.month, d.day)


def _bron(rekening_id) -> dict:
    return {"type": "account", "id": rekening_id}


def _posten(rekening: dict) -> list[dict]:
    return met_documenten(list(tax_items_col.find(bron("account", rekening["_id"])).sort("year", 1)))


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
    bezet = set(tax_items_col.distinct("source.id", {"year": post["year"], "source.type": "account"}))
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
    los = {"kind": "bank", "source": None}
    for gevonden in list(tax_items_col.find(los).sort("year", 1)):
        post = tax_items_col.find_one({"_id": gevonden["_id"], **los})
        if not post:
            continue  # intussen door een ander verzoek gekoppeld
        nieuw = False
        vorige = tax_items_col.find_one({"_id": post["previousId"]}, {"source": 1}) if post.get("previousId") else None
        rekening_id = bron_id(vorige or {}, "account")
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
                "order": volgorde(), "balances": [],
            }
            try:
                accounts_col.insert_one(rekening)
            except DuplicateKeyError:
                if not accounts_col.find_one({"_id": rekening_id}):
                    continue  # naam net door een ander verzoek gebruikt: de volgende keer opnieuw
            else:
                nieuw = True
                _vul_aan(rekening, post)
        try:
            gelukt = tax_items_col.update_one({"_id": post["_id"], "source": None}, {"$set": {"source": _bron(rekening_id)}}).matched_count
        except DuplicateKeyError:
            gelukt = False  # die rekening heeft dit jaar al een post
        if nieuw and not gelukt and not tax_items_col.find_one(bron("account", rekening_id)):
            accounts_col.delete_one({"_id": rekening_id})  # een ander verzoek was eerder: onze is overbodig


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

def post_voor(rekening: dict, jaar: int) -> dict:
    """De post van deze rekening in dit belastingjaar; bestaat hij nog niet, dan komt hij erbij."""
    zoek = {"year": jaar, **bron("account", rekening["_id"])}
    if post := tax_items_col.find_one(zoek):
        return post
    vorige = tax_items_col.find_one({"year": jaar - 1, **bron("account", rekening["_id"])}, {"_id": 1})
    post = {
        "year": jaar, "kind": "bank", "title": rekening["name"], "counterparty": rekening.get("provider"),
        "amount": None, "date": None, "status": "expected", "recurring": not rekening.get("closedAt"),
        "periodic": False, "notes": None, "documents": [], "previousId": vorige["_id"] if vorige else None,
        "source": _bron(rekening["_id"]), "asset": box3_type(rekening),
        "box3": {"accountNumber": rekening.get("number")},
    }
    try:
        post["_id"] = tax_items_col.insert_one(post).inserted_id
    except DuplicateKeyError:
        return tax_items_col.find_one(zoek)  # tegelijk door een ander verzoek gemaakt
    # De post van het jaar erna hoort hierbij: dan schuift de stand op 31 december door
    tax_items_col.update_one(
        {"year": jaar + 1, "previousId": None, **bron("account", rekening["_id"])}, {"$set": {"previousId": post["_id"]}}
    )
    return post


def zorg_voor_post(rekening: dict) -> None:
    """Een rekening die meetelt in box 3 staat bij Aangifte (daarna elk jaar vanzelf, zie zet_klaar)."""
    if box3_type(rekening) and not rekening.get("closedAt") and not tax_items_col.find_one(bron("account", rekening["_id"])):
        post_voor(rekening, vandaag().year)


def rekening_gewijzigd(oud: dict, nieuw: dict) -> None:
    """De posten bij Aangifte volgen de rekening: naam, bank, nummer en soort. Opgeheven = volgend jaar
    geen post meer. Hoort hij niet (meer) in box 3, dan verdwijnen de posten."""
    posten = _posten(oud)
    if box3_type(oud) and not box3_type(nieuw):
        _uit_box3(nieuw, posten)
        return
    for post in posten:
        zet = {"counterparty": nieuw.get("provider"), "asset": box3_type(nieuw),
               "box3": {**(post.get("box3") or {}), "accountNumber": nieuw.get("number")}}
        if post["title"] == oud["name"]:
            zet["title"] = nieuw["name"]  # een eigen titel bij Aangifte blijft
        tax_items_col.update_one({"_id": post["_id"]}, {"$set": zet})
    if oud.get("closedAt") != nieuw.get("closedAt"):
        _opgeheven(nieuw, posten)
    if not box3_type(oud) and box3_type(nieuw):
        # Standen op 1 januari horen nu bij Aangifte
        accounts_col.update_one({"_id": nieuw["_id"]}, {"$set": {"balances": []}})
        for stand in nieuw.get("balances") or []:
            zet_stand(nieuw["_id"], stand["date"], stand["amount"])
        zorg_voor_post(nieuw)


def _opgeheven(rekening: dict, posten: list[dict]) -> None:
    dicht = rekening.get("closedAt")
    for post in posten:
        if dicht and post["year"] > dicht.year and post.get("amount") is None and not post.get("documents"):
            tax_items_col.delete_one({"_id": post["_id"]})  # stond al klaar voor na het opheffen
        else:
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"recurring": not dicht}})


def _heeft_cijfers(post: dict) -> bool:
    """Documenten of jaarcijfers (rente, dividend, ...): niet zomaar weggooien."""
    extra = {k: v for k, v in (post.get("box3") or {}).items() if k not in ("accountNumber", "endValue")}
    return bool(post.get("documents")) or any(v is not None for v in extra.values())


def _uit_box3(rekening: dict, posten: list[dict]) -> None:
    balances = {s["date"]: s["amount"] for s in standen(rekening, posten)}
    accounts_col.update_one(
        {"_id": rekening["_id"]}, {"$set": {"balances": [{"date": d, "amount": b} for d, b in sorted(balances.items())]}}
    )
    for post in posten:
        if _heeft_cijfers(post):
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"status": "skipped", "recurring": False}})
        else:
            tax_items_col.delete_one({"_id": post["_id"]})


def post_gewijzigd(post: dict) -> None:
    """Na wijzigen bij Aangifte: bank, nummer en type gelden ook voor de rekening."""
    if post["kind"] != "bank":
        if bron_id(post, "account"):
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"source": None}})
        return
    if not bron_id(post, "account"):
        koppel_posten()
        return
    rekening = accounts_col.find_one({"_id": bron_id(post, "account")})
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

def zet_stand(rekening_id, datum: datetime, bedrag: int) -> None:
    """De stand op een datum. In box 3 gaan 1 januari en 31 december naar de post bij Aangifte, voor
    vorig jaar en dit jaar (de aangiftes die nog spelen) en elk jaar dat er al staat."""
    rekening = accounts_col.find_one({"_id": rekening_id})
    datum = _dag(datum.year, datum.month, datum.day)
    if datum > _nu():
        raise HTTPException(status_code=422, detail="Kies een datum tot en met vandaag")
    if box3_type(rekening):
        def bij_aangifte(jaar):
            bestaat = tax_items_col.find_one({"year": jaar, **bron("account", rekening_id)})
            return bestaat or (post_voor(rekening, jaar) if vandaag().year - 1 <= jaar <= vandaag().year else None)

        def zet_eind(post):
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"box3": {**(post.get("box3") or {}), "endValue": bedrag}}})

        if (datum.month, datum.day) == (1, 1) and (post := bij_aangifte(datum.year)):
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"amount": bedrag}})
            if vorige := tax_items_col.find_one({"year": datum.year - 1, **bron("account", rekening_id)}):
                zet_eind(vorige)
            return
        if (datum.month, datum.day) == (12, 31) and (post := bij_aangifte(datum.year)):
            zet_eind(post)
            tax_items_col.update_one({"year": datum.year + 1, **bron("account", rekening_id)}, {"$set": {"amount": bedrag}})
            return
        zorg_voor_post(rekening)
    rest = [s for s in rekening.get("balances") or [] if s["date"] != datum]
    accounts_col.update_one(
        {"_id": rekening_id},
        {"$set": {"balances": sorted([*rest, {"date": datum, "amount": bedrag}], key=lambda s: s["date"])}},
    )


def standen(rekening: dict, posten: list[dict]) -> list[dict]:
    """Alle bekende standen, oudste eerst: [{date, amount}]"""
    uit = {s["date"]: s["amount"] for s in rekening.get("balances") or []}
    begin = {p["year"]: p["amount"] for p in posten if p.get("amount") is not None}
    for post in posten:
        eind = (post.get("box3") or {}).get("endValue")
        if eind is not None and post["year"] + 1 not in begin:
            uit[_dag(post["year"], 12, 31)] = eind
    uit.update({_dag(jaar, 1, 1): bedrag for jaar, bedrag in begin.items()})
    return [{"date": d, "amount": uit[d]} for d in sorted(uit)]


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
    schuif_door(nu.year - 1)
    rekeningen = []
    for r in accounts_col.find().sort("order", 1):
        posten = _posten(r)
        r["type"] = soort(r)
        r["standen"] = standen(r, posten)
        laatste = stand_op(r["standen"], nu)
        r.update({
            "contractCount": tel_zichtbaar(contracts_col, {"accountId": r["_id"], **lopend_filter()}),
            "balances": r.get("balances") or [],
            "box3": box3_type(r) is not None,
            "current": laatste,
            "years": [
                {"itemId": p["_id"], "year": p["year"], "start": p.get("amount"),
                 "end": (p.get("box3") or {}).get("endValue"), "status": p["status"], "documents": len(p.get("documents") or [])}
                for p in reversed(posten)
            ],
        })
        rekeningen.append(r)
    return rekeningen


def overzicht() -> dict:
    """Alles voor de tab Vermogen: de rekeningen met hun standen, het totaal nu en op elke 1 januari.
    Ook de rekeningen die je huisgenoot met je deelt."""
    nu = _nu()
    rekeningen = zichtbaar(_met_standen)
    jaren = [s["date"].year + (0 if (s["date"].month, s["date"].day) == (1, 1) else 1) for r in rekeningen for s in r["standen"]]
    verloop = [
        {"date": _dag(j, 1, 1), **_optellen(rekeningen, _dag(j, 1, 1))}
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
        if not _leeg(post) and not _leeg(al[post["year"]]):
            raise HTTPException(
                status_code=409,
                detail=f"Beide hebben cijfers voor {post['year']} bij Aangifte. Verwijder daar eerst de post die niet klopt.",
            )
    for post in dubbel:
        weg, blijft = (post, al[post["year"]]) if _leeg(post) else (al[post["year"]], post)
        tax_items_col.update_many({"previousId": weg["_id"]}, {"$set": {"previousId": blijft["_id"]}})
        tax_items_col.delete_one({"_id": weg["_id"]})
    tax_items_col.update_many(bron("account", van["_id"]), {"$set": {"source": _bron(doel["_id"])}})
    los_in_huis(contracts_col, {"accountId": van["_id"]}, {"$set": {"accountId": doel["_id"]}})
    balances = {s["date"]: s for s in [*(van.get("balances") or []), *(doel.get("balances") or [])]}
    zet = {"balances": [balances[d] for d in sorted(balances)]}
    for veld in ("provider", "number", "last4", "notes"):
        if not doel.get(veld) and van.get(veld):
            zet[veld] = van[veld]
    accounts_col.update_one({"_id": doel["_id"]}, {"$set": zet})
    accounts_col.delete_one({"_id": van["_id"]})


def _leeg(post: dict) -> bool:
    return post.get("amount") is None and (post.get("box3") or {}).get("endValue") is None and not _heeft_cijfers(post)


def verwijder(rekening: dict) -> None:
    """Weg, met de cijfers bij Aangifte. Contracten blijven, zonder rekening. Met documenten erbij niet:
    dan hoort hij bij een aangifte en kun je hem beter opheffen."""
    posten = _posten(rekening)
    if any(p.get("documents") for p in posten):
        raise HTTPException(status_code=409, detail="Bij Aangifte staan documenten van deze rekening. Vul liever een einddatum in, dan blijft dat bewaard.")
    tax_items_col.delete_many(bron("account", rekening["_id"]))
    los_in_huis(contracts_col, {"accountId": rekening["_id"]}, {"$set": {"accountId": None}})
    accounts_col.delete_one({"_id": rekening["_id"]})
