"""Wat je over Mijn situatie kunt vragen."""
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from kern.personen import wie_er_zijn
from modules.situatie.profiel import mijn_situatie as situatie

RELATIE = {"single": "geen partner", "cohabiting": "samenwonend", "married": "getrouwd of geregistreerd partnerschap", None: None}
WONING = {"own": "koophuis", "rent": "huurhuis", None: None}


def mijn_situatie() -> dict:
    s = situatie()
    return {
        "relatie": RELATIE[s["relation"]], "woning": WONING[s["home"]],
        "kale_huur_per_maand": euro(s["rent"]) if s["home"] == "rent" else None,
        "inkomen_partner_per_jaar": euro(s["partnerIncome"]), "vermogen_partner": euro(s["partnerAssets"]),
        "in_huis": [
            {"naam": p["name"], "kind": p["kind"] == "child", "geboren": datum(p["birthDate"]), "ikzelf": p["me"]}
            for p in wie_er_zijn()
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "mijn_situatie",
        "Iemands persoonlijke situatie: wel of geen partner, koop of huur, en wie er in huis wonen met hun "
        "geboortedatum. Leeg betekent nog niet ingevuld.",
        mijn_situatie,
    ),
]
