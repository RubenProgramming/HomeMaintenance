"""De ochtendmelding over contracten: een opzegdeadline die nadert, of een einddatum."""
from datetime import date

from kern.module import Melding
from kern.verstuurd import al_verstuurd
from modules.lasten.gegevens import contracts_col, meldingsleutel
from modules.lasten.regels import meldingen_voor


def lasten_voor(dag: date) -> list[dict]:
    """Contracten met iets te melden (opzegdeadline nadert, einddatum), zie regels.py."""
    al = al_verstuurd()
    return [
        {"sleutel": meldingsleutel(contract["_id"], sleutel), "naam": contract["name"], "tekst": tekst}
        for contract in contracts_col.find({"archivedAt": None}) for sleutel, tekst in meldingen_voor(contract, dag)
        if meldingsleutel(contract["_id"], sleutel) not in al
    ]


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
    # Elke contractmelding komt maar één keer
    return Melding(lasten_bericht(meldingen), len(meldingen), tuple(m["sleutel"] for m in meldingen))
