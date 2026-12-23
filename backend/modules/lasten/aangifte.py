"""Welke contracten meetellen voor de belasting (taxKind), als post voor Aangifte."""
from kern.module import Bron, Post
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import kosten_in_jaar


def posten(jaar: int) -> list[Post]:
    """Het bedrag is wat je dat jaar aan het contract betaalt. Bij giften gaan ANBI, RSIN, periodiek en de akte
    mee: één keer invullen in Vaste lasten, elk jaar goed."""
    uit = []
    for contract in contracts_col.find({"taxKind": {"$ne": None}}):
        kosten = kosten_in_jaar(contract, jaar)
        if kosten <= 0:
            continue
        zet = {"kind": contract["taxKind"]}
        if contract["taxKind"] == "gift" and (contract.get("taxGift") or contract.get("taxPeriodic")):
            zet.update({"gift": contract.get("taxGift"), "periodic": bool(contract.get("taxPeriodic"))})
        uit.append(Post(contract["_id"], {"title": contract["name"], "counterparty": contract.get("provider")}, zet, bedrag=kosten))
    return uit


def post_weg(contract_id, jaar: int) -> None:
    """Het contract telt dan helemaal niet meer mee voor de belasting."""
    contracts_col.update_one({"_id": contract_id}, {"$set": {"taxKind": None}})


CONTRACT = Bron("contract", posten, post_weg)
