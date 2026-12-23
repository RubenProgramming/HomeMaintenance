"""Begin februari en maart: nog stukken verwacht voor de aangifte? Eén keer per maand."""
from datetime import date

from kern import instellingen
from kern.module import Melding
from modules.aangifte.regels import herinnering


def melding(dag: date) -> Melding | None:
    gevonden = herinnering(dag)
    if not gevonden:
        return None
    sleutel, titel, tekst = gevonden
    if sleutel in instellingen.lees("belasting").get("notified", []):
        return None

    def onthoud():
        instellingen.wijzig("belasting", {"$addToSet": {"notified": sleutel}})

    return Melding({"titel": titel, "tekst": tekst, "url": "/financien/aangifte", "tag": "belasting"}, 1, onthoud)
