"""Voorstellen voor "Door wie" (modules/huis/logboek.py)."""
import mongomock
from conftest import dag

from modules.huis.logboek import uitvoerders


def test_uitvoerders_vaakst_eerst_zonder_dubbele():
    col = mongomock.MongoClient(tz_aware=True)["onderhoud"]["logs"]
    col.insert_many([
        {"doneAt": dag(2025, 1, 1), "performedBy": "zelf"},
        {"doneAt": dag(2026, 1, 1), "performedBy": " Zelf "},
        {"doneAt": dag(2026, 2, 1), "performedBy": "Zelf"},
        {"doneAt": dag(2026, 3, 1), "performedBy": "Monteur Jansen"},
        {"doneAt": dag(2026, 4, 1), "performedBy": None},
        {"doneAt": dag(2026, 5, 1), "performedBy": ""},
        {"doneAt": dag(2026, 6, 1)},
    ])
    assert uitvoerders(col) == ["Zelf", "Monteur Jansen"]


def test_uitvoerders_leeg_logboek():
    col = mongomock.MongoClient()["onderhoud"]["logs"]
    assert uitvoerders(col) == []
