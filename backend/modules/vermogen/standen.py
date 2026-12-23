"""De standen van rekeningen (verzameling balances): per rekening hoogstens één bedrag per dag.

Dit is de enige plek waar een stand staat. Ook Aangifte leest hem hier: de stand op 1 januari en op 31 december
van een post in box 3. De stand op 31 december en die op 1 januari erna zijn hetzelfde getal, dus één van de twee
is genoeg. (Alleen in oude gegevens kunnen ze allebei staan en verschillen; dat blijft zo tot je er een wijzigt.)
"""
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from modules.vermogen.gegevens import accounts_col, balances_col

Standen = dict[datetime, int]  # datum -> bedrag in centen


def dag(jaar: int, maand: int, d: int) -> datetime:
    return datetime(jaar, maand, d, tzinfo=timezone.utc)


def van(*rekeningen: ObjectId) -> dict[ObjectId, Standen]:
    """Per rekening alle standen, oudste eerst."""
    uit = {r: {} for r in rekeningen}
    if rekeningen:
        for stand in balances_col.find({"accountId": {"$in": list(rekeningen)}}).sort("date", 1):
            uit[stand["accountId"]][stand["date"]] = stand["amount"]
    return uit


def begin(standen: Standen, jaar: int) -> int | None:
    """De stand op 1 januari."""
    return standen.get(dag(jaar, 1, 1), standen.get(dag(jaar - 1, 12, 31)))


def eind(standen: Standen, jaar: int) -> int | None:
    """De stand op 31 december."""
    return standen.get(dag(jaar, 12, 31), standen.get(dag(jaar + 1, 1, 1)))


def zet(rekening: ObjectId, datum: datetime, bedrag: int) -> None:
    for poging in (1, 2):
        try:
            balances_col.update_one({"accountId": rekening, "date": datum}, {"$set": {"amount": bedrag}}, upsert=True)
            return
        except DuplicateKeyError:  # tegelijk door een ander verzoek toegevoegd: dan nu wijzigen
            if poging == 2:
                raise


def zet_jaarwisseling(rekening: ObjectId, datum: datetime, bedrag: int | None) -> None:
    """De stand op 1 januari of 31 december van een rekening in box 3; None = leegmaken. Die van de dag ernaast is
    hetzelfde getal: die gaat weg als je een nieuwe invult, of als hij het was die je leegmaakt."""
    naast = datum + timedelta(days=-1 if datum.month == 1 else 1)
    if bedrag is not None:
        zet(rekening, datum, bedrag)
        weg(rekening, naast)
    elif not balances_col.delete_one({"accountId": rekening, "date": datum}).deleted_count:
        weg(rekening, naast)


def weg(rekening: ObjectId, *datums: datetime) -> None:
    balances_col.delete_many({"accountId": rekening, "date": {"$in": list(datums)}})


def alles_weg(rekening: ObjectId) -> None:
    balances_col.delete_many({"accountId": rekening})


def voeg_samen(uit: ObjectId, naar: ObjectId) -> None:
    """Hebben ze allebei een stand op dezelfde dag, dan blijft die van `naar`."""
    standen = van(uit, naar)
    for datum, bedrag in standen[uit].items():
        if datum not in standen[naar]:
            zet(naar, datum, bedrag)
    alles_weg(uit)


def neem_over() -> None:
    """Standen stonden eerst in de rekening zelf. Bij elke start: movedBalances onthoudt wat al over is, zodat ook
    meekomt wat de vorige versie van de app tijdens een update nog bewaart, en een verwijderde stand wegblijft."""
    for rekening in list(accounts_col.find({"balances.0": {"$exists": True}}, {"balances": 1, "movedBalances": 1})):
        al = rekening.get("movedBalances") or []
        if nieuw := [s for s in rekening["balances"] if s not in al]:
            for stand in nieuw:
                zet(rekening["_id"], stand["date"], stand["amount"])
            accounts_col.update_one({"_id": rekening["_id"]}, {"$set": {"movedBalances": rekening["balances"]}})
