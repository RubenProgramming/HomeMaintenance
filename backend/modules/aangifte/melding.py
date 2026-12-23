"""Begin februari en maart: nog stukken verwacht voor de aangifte? Eén keer per maand."""
from datetime import date

from kern.database import instellingen_col
from kern.module import Melding
from modules.aangifte.regels import herinnering


def melding(dag: date) -> Melding | None:
    gevonden = herinnering(dag)
    if not gevonden:
        return None
    sleutel, titel, tekst = gevonden
    if sleutel in (instellingen_col.find_one({"_id": "belasting"}) or {}).get("notified", []):
        return None

    def onthoud():
        instellingen_col.update_one({"_id": "belasting"}, {"$addToSet": {"notified": sleutel}}, upsert=True)

    return Melding({"titel": titel, "tekst": tekst, "url": "/financien/aangifte", "tag": "belasting"}, 1, onthoud)
