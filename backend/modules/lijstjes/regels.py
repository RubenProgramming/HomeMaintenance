from kern.delen import zichtbaar
from modules.lijstjes.gegevens import todo_lists_col


def zorg_voor_algemene_lijst() -> None:
    """Iedereen begint met één algemene lijst. Bij elke start, en voor wie nieuw is."""
    todo_lists_col.update_one({"main": True}, {"$setOnInsert": {"name": "Algemeen", "order": 0, "items": []}}, upsert=True)


def lijsten() -> list[dict]:
    """Je eigen lijstjes, en daarna wat een huisgenoot met je deelt."""
    return zichtbaar(lambda: list(todo_lists_col.find().sort("order", 1)))
