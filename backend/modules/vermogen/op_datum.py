"""Wat andere modules van je vermogen mogen weten."""
from kern.datum import vandaag
from modules.vermogen import regels
from modules.vermogen.gegevens import accounts_col
from modules.vermogen.standen import dag


def box3_op_1_januari(jaar: int) -> dict | None:
    """Je eigen bezit min schulden in box 3 op 1 januari. Is het nog geen 1 januari, dan met de laatste standen
    (estimate). Is de stand op die dag van een rekening niet bekend, dan telt de eerste erna (later: welke).
    missing = rekeningen zonder één stand, die tellen niet mee. None = geen enkele stand bekend."""
    rekeningen = [r for r in regels._met_standen() if r["box3"]]
    if not rekeningen:
        return None
    op = dag(jaar, 1, 1)
    later = regels._optellen(rekeningen, op)["missing"]
    for r in rekeningen:
        if r["standen"] and not regels.stand_op(r["standen"], op):
            r["standen"] = [{**r["standen"][0], "date": op}]
    som = regels._optellen(rekeningen, op)
    if not any(r["standen"] for r in rekeningen):
        return None
    return {
        "total": max(som["total"], 0), "missing": som["missing"], "later": [n for n in later if n not in som["missing"]],
        "estimate": op.date() > vandaag(),
    }


def heeft_eigen_huis() -> bool:
    return accounts_col.count_documents({"type": "home", "closedAt": None}, limit=1) > 0
