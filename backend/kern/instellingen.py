"""Kleine dingen die de app per persoon onthoudt, zoals wanneer de laatste back-up was."""
from kern.database import instellingen_col
from kern.huishouden import persoon


def _sleutel(naam: str) -> str:
    return f"{naam}:{persoon()}"


def lees(naam: str) -> dict:
    return instellingen_col.find_one({"_id": _sleutel(naam)}) or {}


def wijzig(naam: str, wijziging: dict) -> None:
    instellingen_col.update_one({"_id": _sleutel(naam)}, wijziging, upsert=True)
