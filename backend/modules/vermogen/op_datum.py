"""Wat andere modules van je vermogen mogen weten."""
from kern.datum import vandaag
from modules.vermogen import regels
from modules.vermogen.gegevens import accounts_col
from modules.vermogen.standen import dag


def box3_op_1_januari(jaar: int) -> dict | None:
    """Je eigen bezit min schulden in box 3 op 1 januari. Is het nog geen 1 januari, dan met de laatste standen
    (estimate). missing = rekeningen zonder stand. None = geen rekeningen in box 3."""
    rekeningen = [r for r in regels._met_standen() if r["box3"]]
    if not rekeningen:
        return None
    op = dag(jaar, 1, 1)
    som = regels._optellen(rekeningen, op)
    return {"total": max(som["total"], 0), "missing": som["missing"], "estimate": op.date() > vandaag()}


def heeft_eigen_huis() -> bool:
    return accounts_col.count_documents({"type": "home", "closedAt": None}, limit=1) > 0
