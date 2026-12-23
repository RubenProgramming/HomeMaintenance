"""Wat je over Vermogen kunt vragen."""
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from modules.vermogen import regels

SOORTEN = {
    "payment": "betaalrekening", "savings": "spaarrekening", "investment": "beleggingen", "crypto": "crypto",
    "lent": "uitgeleend geld", "property": "onroerend goed", "other": "ander bezit", "debt": "schuld",
    "home": "eigen huis", "mortgage": "hypotheek", "pension": "pensioen",
}


def _totaal(op: dict) -> dict:
    return {"datum": datum(op["date"]), "bezit": euro(op["assets"]), "schulden": euro(op["debts"]),
            "vermogen": euro(op["total"]), "stand_onbekend": op["missing"]}


def vermogen() -> dict:
    alles = regels.overzicht()
    return {
        "nu": _totaal(alles["now"]),
        "elk_jaar_op_1_januari": [_totaal(op) for op in alles["history"]],
        "rekeningen": [
            {"id": str(r["_id"]), "naam": r["name"], "soort": SOORTEN[r["type"]], "aanbieder": r.get("provider"),
             "stand": euro((r["current"] or {}).get("amount")), "stand_van": datum((r["current"] or {}).get("date")),
             "schuld": r["type"] in regels.SCHULDEN, "opgeheven": datum(r.get("closedAt"))}
            for r in alles["accounts"]
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "vermogen",
        "Alle rekeningen, beleggingen, bezit en schulden met de laatst bekende stand, het totale vermogen nu en op "
        "elke 1 januari. stand_onbekend noemt rekeningen die niet in het totaal zitten.",
        vermogen,
    ),
]
