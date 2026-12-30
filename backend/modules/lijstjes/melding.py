"""De ochtendmelding over Lijstjes: taken met een datum van vandaag of eerder. Net als bij onderhoud komt hij
elke ochtend terug tot de taak af is. Taken in een gedeelde lijst krijgt iedereen in huis."""
from datetime import date

from kern.datum import als_dag
from kern.module import Melding
from modules.lijstjes.regels import lijsten


def taken_voor(dag: date) -> list[dict]:
    taken = [
        {"titel": t["title"], "lijst": lijst["name"], "lijstId": str(lijst["_id"]), "teLaat": als_dag(t["dueDate"]) < dag}
        for lijst in lijsten() for t in lijst["items"]
        if not t["doneAt"] and t.get("dueDate") and als_dag(t["dueDate"]) <= dag
    ]
    return sorted(taken, key=lambda t: (not t["teLaat"], t["titel"]))


def bericht(taken: list[dict]) -> dict:
    te_laat = sum(t["teLaat"] for t in taken)
    if len(taken) == 1:
        titel = f"{'Te laat' if te_laat else 'Vandaag'}: {taken[0]['titel']}"
        tekst = taken[0]["lijst"]
    else:
        titel = f"{len(taken)} taken op je lijstjes" + (f", {te_laat} te laat" if te_laat else "")
        tekst = ", ".join(t["titel"] for t in taken[:4]) + (f" en nog {len(taken) - 4}" if len(taken) > 4 else "")
    in_lijsten = {t["lijstId"] for t in taken}
    url = f"/lijstjes/{in_lijsten.pop()}" if len(in_lijsten) == 1 else "/lijstjes"
    # Een eigen tag: anders vervangt deze melding die van het onderhoud
    return {"titel": titel, "tekst": tekst, "url": url, "tag": "lijstjes"}


def melding(dag: date) -> Melding | None:
    taken = taken_voor(dag)
    return Melding(bericht(taken), len(taken)) if taken else None
