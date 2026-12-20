"""Belasting: stukken verzamelen voor de aangifte inkomstenbelasting.

Rekenregels zonder FastAPI, zodat ze los te testen zijn:
- terugkerende posten van vorig jaar staan dit jaar vanzelf als "verwacht" klaar
- de herinnering in februari en maart als er nog stukken ontbreken
"""
from datetime import date

from pymongo.errors import DuplicateKeyError

from database import tax_items_col

# Wat er van een post meegaat naar volgend jaar. Bedrag, datum en documenten niet: die zijn per jaar.
MEE_NAAR_VOLGEND_JAAR = ("kind", "title", "counterparty", "recurring", "periodic", "notes")

# Herinneren in de eerste week van februari (de meeste jaaropgaven zijn dan binnen)
# en van maart (de aangifte gaat open).
HERINNER_MAANDEN = {2: "februari", 3: "maart"}
HERINNER_DAGEN = 7


def zet_klaar(jaar: int, huidig_jaar: int) -> int:
    """Terugkerende posten doorzetten tot en met `jaar` (niet verder dan het huidige jaar).

    Per jaar kijken we naar het jaar ervoor, oudste eerst: zo komt een post uit 2024 ook in 2026
    als je 2025 nooit opende. De unieke index op (year, sourceId) voorkomt dubbele posten.
    Geeft het aantal nieuwe posten terug.
    """
    eerste = tax_items_col.find_one(sort=[("year", 1)], projection={"year": 1})
    if not eerste:
        return 0
    nieuw = 0
    for j in range(eerste["year"] + 1, min(jaar, huidig_jaar) + 1):
        for bron in tax_items_col.find({"year": j - 1, "recurring": True}):
            if tax_items_col.find_one({"year": j, "sourceId": bron["_id"]}, projection={"_id": 1}):
                continue
            post = {veld: bron.get(veld) for veld in MEE_NAAR_VOLGEND_JAAR}
            post.update({
                "year": j, "amount": None, "date": None, "status": "expected",
                "documents": [], "sourceId": bron["_id"],
            })
            try:
                tax_items_col.insert_one(post)
                nieuw += 1
            except DuplicateKeyError:
                pass  # tegelijk door een ander verzoek klaargezet
    return nieuw


def herinnering(op: date) -> tuple[str, str, str] | None:
    """(sleutel, titel, tekst) als er vandaag een herinnering hoort, anders None.

    In februari 2027 gaat het om de aangifte over 2026. De sleutel zorgt dat hij per
    maand maar één keer komt (de dagelijkse melding onthoudt welke verstuurd zijn).
    """
    maand = HERINNER_MAANDEN.get(op.month)
    if not maand or op.day > HERINNER_DAGEN:
        return None
    jaar = op.year - 1
    zet_klaar(jaar, op.year)
    verwacht = list(tax_items_col.find({"year": jaar, "status": "expected"}, {"title": 1}).sort("title", 1))
    if not verwacht:
        return None
    namen = [p["title"] for p in verwacht]
    tekst = ", ".join(namen[:4]) + (f" en nog {len(namen) - 4}" if len(namen) > 4 else "")
    titel = f"Belasting {jaar}: nog {len(namen)} {'stuk' if len(namen) == 1 else 'stukken'} verwacht"
    return f"{jaar}:{maand}", titel, tekst
