"""Wat andere modules van je inkomen mogen weten."""
from modules.inkomen.gegevens import businesses_col, jobs_col, met_boekingen
from modules.inkomen.regels import jaaroverzicht, zzp_jaar


def inkomen_in(jaar: int) -> dict | None:
    """Je eigen inkomen in een jaar, zoals het nu in de app staat: het fiscale loon (na je pensioenpremie) plus de
    winst, zonder aftrekposten. profit apart, want van een later jaar weten we die nog niet. None = niets bekend."""
    banen, bedrijven = list(jobs_col.find()), met_boekingen(list(businesses_col.find()))
    if not banen and not bedrijven:
        return None
    loon = sum(jaaroverzicht(b, jaar)["taxable"] for b in banen)
    winst = sum(zzp_jaar(b, jaar)["profit"] for b in bedrijven)
    return {"total": max(loon + winst, 0), "wage": loon, "profit": winst if bedrijven else None}
