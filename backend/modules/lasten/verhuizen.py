"""Wat er met contracten gebeurt als iemand uit het huishouden gaat."""
from kern.delen import los_in_huis
from kern.huishouden import EIGENAAR, persoon
from modules.lasten.gegevens import contracts_col
from modules.vermogen.gegevens import accounts_col


def uit_elkaar() -> None:
    """Een contract kan van een gedeelde rekening van de ander gaan. Straks kun je daar niet meer bij."""
    eigen = accounts_col.distinct("_id")
    contracts_col.update_many({"accountId": {"$nin": [*eigen, None]}}, {"$set": {"accountId": None}})
    los_in_huis(contracts_col, {"accountId": {"$in": eigen}, EIGENAAR: {"$ne": persoon()}}, {"$set": {"accountId": None}})
