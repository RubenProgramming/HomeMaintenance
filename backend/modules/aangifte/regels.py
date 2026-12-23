"""Belasting: stukken verzamelen voor de aangifte inkomstenbelasting.

Rekenregels zonder FastAPI, zodat ze los te testen zijn:
- terugkerende posten van vorig jaar staan dit jaar vanzelf als "verwacht" klaar
- de stand op 31 december van een rekening is de stand op 1 januari van het jaar erna
"""
from pymongo.errors import DuplicateKeyError

from modules.aangifte.gegevens import bron_id, tax_items_col

# Wat er van een post meegaat naar volgend jaar. Bedrag, datum en documenten niet: die zijn per jaar.
# Van de box 3-cijfers alleen het rekeningnummer; de gegevens van een gift (akte) blijven gelden.
# Van een onderneming (ZZP) de vaste gegevens, niet de cijfers of welke stukken je al had.
MEE_NAAR_VOLGEND_JAAR = ("kind", "title", "counterparty", "recurring", "periodic", "notes", "asset", "gift", "income")
ZZP_VAST = ("form", "kvk", "kor")

def zzp_stukken(business: dict) -> list[str]:
    """Welke stukken een onderneming per jaar nodig heeft (zelfde lijst als zzpStukken in de frontend).
    Balans alleen bij "onderneming"; geen btw-aangiftes in de KOR."""
    stukken = ["results"]
    if business.get("form") == "enterprise":
        stukken.append("balance")
    if not business.get("kor"):
        stukken += ["vat1", "vat2", "vat3", "vat4"]
    return stukken


def zzp_status(post: dict) -> str | None:
    """Een eigen onderneming is pas binnen als omzet, kosten en alle stukken er zijn; een document
    of een vinkje alleen is niet genoeg. None voor andere posten, en als hij "niet nodig" is."""
    business = post.get("business")
    if post.get("kind") != "income" or post.get("income") != "business" or not business:
        return None
    if post.get("status") == "skipped":
        return None
    compleet = (
        business.get("revenue") is not None
        and business.get("costs") is not None
        and set(zzp_stukken(business)) <= set(business.get("received") or [])
    )
    return "received" if compleet else "expected"


def zet_klaar(jaar: int, huidig_jaar: int) -> int:
    """Terugkerende posten doorzetten tot en met `jaar` (niet verder dan het huidige jaar).

    Per jaar kijken we naar het jaar ervoor, oudste eerst: zo komt een post uit 2024 ook in 2026
    als je 2025 nooit opende. De unieke index op (year, previousId) voorkomt dubbele posten.
    Geeft het aantal nieuwe posten terug.
    """
    eerste = tax_items_col.find_one(sort=[("year", 1)], projection={"year": 1})
    if not eerste:
        return 0
    nieuw = 0
    for j in range(eerste["year"] + 1, min(jaar, huidig_jaar) + 1):
        for bron in tax_items_col.find({"year": j - 1, "recurring": True}):
            if tax_items_col.find_one({"year": j, "previousId": bron["_id"]}, projection={"_id": 1}):
                continue
            post = {veld: bron.get(veld) for veld in MEE_NAAR_VOLGEND_JAAR}
            # De rekening blijft dezelfde. Andere bronnen zetten elk jaar zelf hun post klaar (bronnen.py)
            post["source"] = bron["source"] if bron_id(bron, "account") else None
            post.update({
                "year": j, "amount": None, "date": None, "status": "expected",
                "documents": [], "previousId": bron["_id"],
                "box3": {"accountNumber": bron["box3"].get("accountNumber")} if bron.get("box3") else None,
                "business": {**{v: bron["business"].get(v) for v in ZZP_VAST}, "kor": bool(bron["business"].get("kor")), "received": []}
                if bron.get("business") else None,
            })
            try:
                tax_items_col.insert_one(post)
                nieuw += 1
            except DuplicateKeyError:
                pass  # tegelijk door een ander verzoek klaargezet
    return nieuw


def zzp_winst(post: dict) -> int | None:
    """Eigen onderneming: de winst (omzet min kosten, zonder btw) is het bedrag van de post.
    None als het geen ZZP-post is of omzet of kosten nog leeg zijn. Verlies telt als 0."""
    if post.get("kind") != "income" or post.get("income") != "business":
        return None
    cijfers = post.get("business") or {}
    if cijfers.get("revenue") is None or cijfers.get("costs") is None:
        return None
    return max(cijfers["revenue"] - cijfers["costs"], 0)


def schuif_door(jaar: int) -> None:
    """Bezit & schulden: de stand op 31 december (box3.endValue) en die op 1 januari van het jaar
    erna (amount van de doorgezette post) zijn hetzelfde getal. Wat je als eerste invult, vult het
    andere aan zolang dat nog leeg is. Kijkt naar `jaar` en het jaar erna (vanuit beide kanten)."""
    for post in tax_items_col.find({"year": {"$in": [jaar, jaar + 1]}, "kind": "bank", "previousId": {"$ne": None}}):
        bron = tax_items_col.find_one({"_id": post["previousId"]}, {"box3": 1})
        if not bron:
            continue
        eind = (bron.get("box3") or {}).get("endValue")
        if post.get("amount") is None and eind is not None:
            tax_items_col.update_one({"_id": post["_id"], "amount": None}, {"$set": {"amount": eind}})
        elif post.get("amount") is not None and eind is None:
            tax_items_col.update_one(
                {"_id": bron["_id"]},
                {"$set": {"box3": {**(bron.get("box3") or {}), "endValue": post["amount"]}}},
            )
