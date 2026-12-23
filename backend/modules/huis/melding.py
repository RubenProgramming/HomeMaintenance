"""De ochtendmelding over onderhoud: wat er vandaag moet of te laat is."""
from datetime import date

from kern.datum import TIJDZONE
from kern.module import Melding
from modules.huis.gegevens import assets_col, tasks_col


def taken_voor(dag: date) -> list[dict]:
    """Taken die op deze dag moeten of te laat zijn (datum in Nederlandse tijd), met apparaatnaam."""
    namen = {a["_id"]: a["name"] for a in assets_col.find({"archivedAt": None}, {"name": 1})}
    taken = []
    for taak in tasks_col.find({"archivedAt": None, "nextDue": {"$ne": None}}):
        datum = taak["nextDue"].astimezone(TIJDZONE).date()
        if datum <= dag and taak["assetId"] in namen:
            taken.append({"titel": taak["title"], "apparaat": namen[taak["assetId"]], "teLaat": datum < dag})
    return sorted(taken, key=lambda t: (not t["teLaat"], t["titel"]))


def dagelijks_bericht(taken: list[dict]) -> dict:
    """Eén melding voor alles van vandaag: kort genoeg voor een vergrendelscherm."""
    te_laat = [t for t in taken if t["teLaat"]]
    if len(taken) == 1:
        taak = taken[0]
        titel = f"{'Te laat' if taak['teLaat'] else 'Vandaag'}: {taak['titel']}"
        tekst = taak["apparaat"]
    else:
        titel = f"{len(taken)} onderhoudstaken" + (f", {len(te_laat)} te laat" if te_laat else "")
        tekst = ", ".join(f"{t['titel']} ({t['apparaat']})" for t in taken[:4])
        if len(taken) > 4:
            tekst += f" en nog {len(taken) - 4}"
    # tag: een nieuwe dagelijkse melding vervangt die van gisteren in plaats van op te stapelen
    return {"titel": titel, "tekst": tekst, "url": "/", "tag": "dagelijks"}


def melding(dag: date) -> Melding | None:
    taken = taken_voor(dag)
    return Melding(dagelijks_bericht(taken), len(taken)) if taken else None
