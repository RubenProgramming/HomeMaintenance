"""Wat andere modules van je vaste lasten mogen weten."""
import re

from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import huidige_prijs, lopend_filter, per_maand

# "Huur" en "Huur woning" wel, "Huurauto", "Huur garage" en "Huurdersvereniging" niet
WONING = re.compile(r"^(kale )?huur( (van )?(de |het |ons |mijn )?(woning|huis|appartement|flat|kamer|studio))?$", re.IGNORECASE)


def huur_van_je_woning() -> int | None:
    """Per maand, als er één lopend contract is dat duidelijk de huur van je woning is."""
    huren = [c for c in contracts_col.find(lopend_filter()) if WONING.match(c["name"].strip())]
    return per_maand(huidige_prijs(huren[0]["prices"])) if len(huren) == 1 else None
