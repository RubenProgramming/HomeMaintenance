"""Wat je over Inkomen kunt vragen."""
from kern.datum import vandaag
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from modules.inkomen.route import inkomen as jaar_van


def inkomen(jaar: int | None = None) -> dict:
    alles = jaar_van(jaar or vandaag().year)
    netto = alles["net"]
    return {
        "jaar": alles["year"],
        "nu_per_maand": {"bruto": euro(alles["month"]["gross"]), "netto_schatting": euro(alles["month"]["net"])},
        "loon_dit_jaar": {
            "bruto": euro(alles["total"]["gross"]), "eigen_pensioenpremie": euro(alles["total"]["pension"]),
            "netto_schatting": euro(netto["year"]) if netto else None,
        },
        "banen": [
            {"id": str(b["_id"]), "werkgever": b["employer"], "uit_dienst": datum(b["endDate"]), "bruto": euro(b["year"]["gross"]),
             "vakantiegeld": euro(b["year"]["holiday"]), "eindejaarsuitkering": euro(b["year"]["yearEnd"]), "bonus": euro(b["year"]["bonus"])}
            for b in alles["jobs"]
        ],
        "ondernemingen": [
            {"id": str(b["_id"]), "naam": b["name"], "omzet": euro(b["year"]["revenue"]), "kosten": euro(b["year"]["costs"]),
             "winst": euro(b["year"]["profit"])}
            for b in alles["businesses"]
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "inkomen",
        "Loon per werkgever en de omzet, kosten en winst van een eigen onderneming in één jaar (zonder jaar: dit jaar), "
        "en wat er nu per maand binnenkomt. Netto is een schatting; er gaat bij een onderneming nog belasting van de winst af.",
        inkomen,
    ),
]
