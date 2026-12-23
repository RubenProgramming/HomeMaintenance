"""Wat je over Aangifte kunt vragen."""
from kern.datum import vandaag
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from modules.aangifte.route import SOORT_MAPPEN, STATUS_TEKST, posten


def aangifte(jaar: int | None = None) -> dict:
    jaar = jaar or vandaag().year - 1
    lijst = posten(jaar)
    return {
        "belastingjaar": jaar,
        "nog_verwacht": sum(p["status"] == "expected" for p in lijst),
        "posten": [
            {"id": str(p["_id"]), "soort": SOORT_MAPPEN[p["kind"]], "wat": p["title"], "van": p.get("counterparty"),
             "bedrag": euro(p.get("amount")), "datum": datum(p.get("date")), "status": STATUS_TEKST[p["status"]],
             "documenten": len(p.get("documents") or [])}
            for p in lijst
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "aangifte",
        "De stukken voor de belastingaangifte over één jaar (zonder jaar: vorig jaar), met bedrag en of ze binnen zijn. "
        "Bij Bezit en schulden is het bedrag de stand op 1 januari.",
        aangifte,
    ),
]
