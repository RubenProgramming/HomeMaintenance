"""Wat andere modules over rekeningen mogen vragen."""
from bson import ObjectId

from kern.delen import vind_zichtbaar
from modules.vermogen.gegevens import accounts_col


def te_gebruiken(rekening_id: ObjectId) -> bool:
    """Een eigen rekening, of een die je huisgenoot met je deelt."""
    return bool(accounts_col.find_one({"_id": rekening_id}, {"_id": 1}) or vind_zichtbaar(accounts_col, rekening_id))


def eigen() -> list[ObjectId]:
    return accounts_col.distinct("_id")
