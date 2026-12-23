"""Begin februari en maart: nog stukken verwacht voor de aangifte? Eén keer per maand."""
from datetime import date

from kern.module import Melding
from kern.verstuurd import al_verstuurd
from modules.aangifte.bronnen import haal_op
from modules.aangifte.gegevens import meldingsleutel, tax_items_col
from modules.aangifte.regels import zet_klaar

# Herinneren in de eerste week van februari (de meeste jaaropgaven zijn dan binnen)
# en van maart (de aangifte gaat open).
HERINNER_MAANDEN = {2: "februari", 3: "maart"}
HERINNER_DAGEN = 7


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
    haal_op(jaar, op.year)
    verwacht = list(tax_items_col.find({"year": jaar, "status": "expected"}, {"title": 1}).sort("title", 1))
    if not verwacht:
        return None
    namen = [p["title"] for p in verwacht]
    tekst = ", ".join(namen[:4]) + (f" en nog {len(namen) - 4}" if len(namen) > 4 else "")
    titel = f"Belasting {jaar}: nog {len(namen)} {'stuk' if len(namen) == 1 else 'stukken'} verwacht"
    return f"{jaar}:{maand}", titel, tekst


def melding(dag: date) -> Melding | None:
    gevonden = herinnering(dag)
    if not gevonden:
        return None
    sleutel, titel, tekst = gevonden
    if meldingsleutel(sleutel) in al_verstuurd():
        return None
    bericht = {"titel": titel, "tekst": tekst, "url": "/financien/aangifte", "tag": "belasting"}
    return Melding(bericht, sleutels=(meldingsleutel(sleutel),))
