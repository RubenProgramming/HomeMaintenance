"""Wat je over Mijn huis kunt vragen."""
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from modules.huis.gegevens import assets_col, logs_col, met_ruimtes, tasks_col


def _namen() -> dict:
    return {a["_id"]: a["name"] for a in assets_col.find({}, {"name": 1})}


def apparaten() -> dict:
    return {"apparaten": [
        {"id": str(a["_id"]), "naam": a["name"], "categorie": a.get("category"), "ruimtes": a.get("locations") or [],
         "merk": a.get("brand"), "model": a.get("model"), "geplaatst": datum(a.get("installedAt")), "specificaties": a.get("specs") or {}}
        for a in met_ruimtes(list(assets_col.find({"archivedAt": None}).sort("name", 1)))
    ]}


def onderhoud() -> dict:
    namen = _namen()
    return {"taken": [
        {"apparaat": namen.get(t["assetId"]), "apparaat_id": str(t["assetId"]), "taak": t["title"],
         "volgende_keer": datum(t["nextDue"]), "elke": t["every"], "eenheid": t["unit"]}
        for t in tasks_col.find({"archivedAt": None}).sort("nextDue", 1)
    ]}


def logboek(jaar: int | None = None) -> dict:
    namen = _namen()
    taken = {t["_id"]: t["title"] for t in tasks_col.find({}, {"title": 1})}
    regels = [
        {"apparaat": namen.get(r["assetId"]), "apparaat_id": str(r["assetId"]), "wat": r.get("title") or taken.get(r.get("taskId")),
         "datum": datum(r["doneAt"]), "door": r.get("performedBy"), "kosten": euro(r.get("cost"))}
        for r in logs_col.find().sort("doneAt", -1)
    ]
    if jaar:
        regels = [r for r in regels if r["datum"].startswith(f"{jaar}-")]
    return {"regels": regels, "totale_kosten": round(sum(r["kosten"] or 0 for r in regels), 2)}


LEESFUNCTIES = [
    Leesfunctie("apparaten", "Alle apparaten in huis, met ruimte, merk, model en specificaties.", apparaten),
    Leesfunctie("onderhoud", "Alle onderhoudstaken met de datum waarop ze weer moeten, de eerste bovenaan.", onderhoud),
    Leesfunctie("logboek", "Uitgevoerd onderhoud en reparaties met kosten, de nieuwste bovenaan. Met jaar alleen dat jaar.", logboek),
]
