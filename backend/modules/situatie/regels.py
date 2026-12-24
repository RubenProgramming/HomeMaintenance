"""Wat volgt er uit je situatie? Zonder FastAPI of database, zodat het los te testen is."""
from collections.abc import Iterable
from datetime import date

# Tot en met dit jaar ben je ook elkaars toeslagpartner als je samenwoont en er een minderjarig kind van een van
# jullie op het adres woont. Vanaf 2027 niet meer:
# https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/berichten/nieuws/toeslagen/regels-toeslagpartners-eenvoudiger-vanaf-1-januari-2027
KIND_TELT_TOT = 2026


def toeslagpartner(relatie: str | None, band: bool | None, kinderen: Iterable[date | None], jaar: int) -> bool | None:
    """band: samenwonend met een samenlevingscontract van de notaris, samen een kind, samen een koophuis, of elkaars
    partner voor het pensioen. None = weten we niet."""
    if relatie is None:
        return None
    if relatie != "cohabiting":
        return relatie == "married"
    if band:
        return True
    if jaar <= KIND_TELT_TOT and any(k and _minderjarig(k, jaar) for k in kinderen):
        return True
    return band


def _minderjarig(geboren: date, jaar: int) -> bool:
    """Ergens in dit jaar nog onder de 18."""
    return geboren.year <= jaar and geboren > date(jaar - 18, 1, 1)
