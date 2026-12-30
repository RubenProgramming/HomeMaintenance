"""Wat je over Lijstjes kunt vragen."""
from kern.lezen import datum
from kern.module import Leesfunctie
from modules.lijstjes.regels import lijsten


def lijstjes(ook_afgerond: bool = False) -> dict:
    return {
        "lijstjes": [
            {
                "naam": lijst["name"],
                "aantal_open": sum(not t["doneAt"] for t in lijst["items"]),
                "taken": [
                    {"wat": t["title"], "voor": datum(t.get("dueDate")), "notitie": t.get("notes"), "afgerond_op": datum(t["doneAt"]),
                     "stappen": [{"wat": s["title"], "klaar": s["done"]} for s in t.get("steps", [])]}
                    for t in lijst["items"] if ook_afgerond or not t["doneAt"]
                ],
            }
            for lijst in lijsten()
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "lijstjes",
        "De eigen to-do-lijstjes met wat er nog open staat, zoals boodschappen of klusjes, met de datum als die er is. "
        "Onderhoud aan apparaten staat hier niet in. Met ook_afgerond komen ook de afgevinkte taken mee.",
        lijstjes,
    ),
]
