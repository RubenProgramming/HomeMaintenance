"""De ochtendmelding over contracten: een opzegdeadline die nadert, of een einddatum."""
from datetime import date

from kern.module import Melding
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import meldingen_voor


def lasten_voor(dag: date) -> list[dict]:
    """Contracten met iets te melden (opzegdeadline nadert, einddatum), zie regels.py."""
    uit = []
    for contract in contracts_col.find({"archivedAt": None}):
        for sleutel, tekst in meldingen_voor(contract, dag):
            uit.append({"id": contract["_id"], "sleutel": sleutel, "naam": contract["name"], "tekst": tekst})
    return uit


def lasten_bericht(meldingen: list[dict]) -> dict:
    """Aparte melding (eigen tag), zodat hij niet wegvalt achter die van het onderhoud."""
    if len(meldingen) == 1:
        m = meldingen[0]
        titel, tekst = f"{m['naam']}: {m['tekst']}", "Tik om je vaste lasten te bekijken"
    else:
        titel = f"{len(meldingen)} contracten vragen aandacht"
        tekst = ", ".join(f"{m['naam']} ({m['tekst']})" for m in meldingen[:4])
        if len(meldingen) > 4:
            tekst += f" en nog {len(meldingen) - 4}"
    return {"titel": titel, "tekst": tekst, "url": "/financien/lasten", "tag": "lasten"}


def melding(dag: date) -> Melding | None:
    meldingen = lasten_voor(dag)
    if not meldingen:
        return None

    def onthoud():
        # Elke contractmelding komt maar één keer
        for m in meldingen:
            contracts_col.update_one({"_id": m["id"]}, {"$addToSet": {"notified": m["sleutel"]}})

    return Melding(lasten_bericht(meldingen), len(meldingen), onthoud)
