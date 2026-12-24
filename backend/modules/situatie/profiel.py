"""Mijn situatie: wat je één keer over jezelf vertelt, en wat elke module ervan mag weten.

Wie er in huis wonen staat in de kern (people), want dat is van het huishouden. Dit is van jou alleen. Of je een
eigen huis hebt en wat je huur is halen we uit Vermogen en Vaste lasten; vul je het hier zelf in, dan gaat dat voor.
Het inkomen en vermogen van een partner vul je altijd zelf in: van een huisgenoot zie je alleen wat die deelt.
"""
from pymongo.errors import DuplicateKeyError

from kern.datum import als_dag, vandaag
from kern.personen import wie_er_zijn
from modules.lasten.huur import huur_van_je_woning
from modules.situatie.gegevens import situations_col
from modules.situatie.regels import toeslagpartner
from modules.vermogen.op_datum import heeft_eigen_huis


def _partner(eigen: dict, jaar: int, mensen: list[dict]) -> bool | None:
    kinderen = [als_dag(p["birthDate"]) for p in mensen if p["kind"] == "child"]
    if sum(p["kind"] == "adult" for p in mensen) > 2:
        kinderen = []  # met meer volwassenen in huis telt een kind niet
    return toeslagpartner(eigen.get("relation"), eigen.get("bond"), kinderen, jaar)


def heeft_toeslagpartner(jaar: int, mensen: list[dict]) -> bool | None:
    """mensen: van wie_er_zijn()."""
    return _partner(situations_col.find_one() or {}, jaar, mensen)


def mijn_situatie() -> dict:
    eigen, mensen, nu = situations_col.find_one() or {}, wie_er_zijn(), vandaag().year
    huur = huur_van_je_woning()
    woning = "own" if heeft_eigen_huis() else "rent" if huur is not None else None
    return {
        "relation": eigen.get("relation"), "bond": eigen.get("bond"),
        "askPartner": any(_partner(eigen, jaar, mensen) for jaar in (nu - 1, nu, nu + 1)),
        "partnerIncome": eigen.get("partnerIncome"), "partnerAssets": eigen.get("partnerAssets"),
        "home": eigen.get("home") or woning, "homeKnown": woning,
        "rent": huur if eigen.get("rent") is None else eigen["rent"], "rentKnown": huur,
    }


def wijzig(velden: dict) -> None:
    if velden.get("relation", "") in (None, "single"):  # dan is er niemand meer van wie dit is
        velden = {**velden, "bond": None, "partnerIncome": None, "partnerAssets": None}
    if not velden:
        return
    for poging in (1, 2):
        try:
            situations_col.update_one({}, {"$set": velden}, upsert=True)
            return
        except DuplicateKeyError:  # tegelijk door een ander verzoek toegevoegd: dan nu wijzigen
            if poging == 2:
                raise


def neem_over(velden: dict) -> None:
    """Wat eerder ergens anders stond. Heb je hier al iets ingevuld, dan gaat dat voor."""
    if not situations_col.find_one():
        wijzig(velden)
