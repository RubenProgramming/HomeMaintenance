"""Wat Vermogen moet weten van de contracten die van een rekening betaald worden."""
from bson import ObjectId

from kern.delen import los_in_huis, tel_zichtbaar
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import lopend_filter


def aantal_lopend(rekening_id: ObjectId) -> int:
    return tel_zichtbaar(contracts_col, {"accountId": rekening_id, **lopend_filter()})


def andere_rekening(van: ObjectId, naar: ObjectId | None) -> None:
    """De contracten gaan voortaan van een andere rekening, of (None) van geen."""
    los_in_huis(contracts_col, {"accountId": van}, {"$set": {"accountId": naar}})
