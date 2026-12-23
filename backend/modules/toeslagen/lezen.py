"""Wat je over Toeslagen kunt vragen."""
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from modules.toeslagen.overzicht import overzicht, standaard_jaar

UITKOMST = {"yes": "recht op", "no": "geen recht op", "missing": "gegevens missen", "check": "zelf narekenen"}
STATUS = {"done": "aangevraagd of loopt al", "dismissed": "niet nodig", None: "nog niets mee gedaan"}


def toeslagen(jaar: int | None = None) -> dict:
    alles = overzicht(jaar or standaard_jaar())
    return {
        "jaar": alles["year"],
        "schatting_per_maand": euro(alles["monthly"]),
        "nog_niet_geregeld_per_maand": euro(alles["openMonthly"]),
        "aanvragen_tot_en_met": datum(alles["applyUntil"]),
        "toeslagen": [
            {"naam": t["name"], "uitkomst": UITKOMST[t["outcome"]], "waarom": t["reason"], "per_maand": euro(t["monthly"]),
             "per_jaar": euro(t["yearly"]), "opmerkingen": t["notes"], "wat_ermee_gedaan": STATUS[t["status"]],
             "ontvangt_per_maand": euro(t["received"]), "klopt_niet_meer": t["change"], "bronnen": t["sources"]}
            for t in alles["benefits"]
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "toeslagen",
        "Zorgtoeslag, huurtoeslag, kindgebonden budget en kinderopvangtoeslag in één jaar (zonder jaar: dit jaar): waar "
        "iemand volgens zijn gegevens recht op heeft, hoeveel per maand, waarom, welke gegevens nog missen en wat al "
        "geregeld is. Het is een schatting; verwijs voor de zekerheid naar de proefberekening van de Belastingdienst.",
        toeslagen,
    ),
]
