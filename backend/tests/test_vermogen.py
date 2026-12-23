"""Vermogen (modules/vermogen): één stand op één plek, en bestaande posten koppelen."""
from datetime import date

import pytest
from conftest import dag, met_document
from fastapi import HTTPException

from modules.aangifte import regels as belasting
from modules.vermogen import regels as vermogen
from modules.vermogen import route as router
from modules.vermogen.modellen import AccountMerge, AccountUpdate, AccountWrite, Balance


@pytest.fixture
def huis(db, monkeypatch):
    """De nep-database voor alle modules die eraan zitten; vandaag is 21 december 2026."""
    for module in (vermogen, router):
        monkeypatch.setattr(module, "accounts_col", db["accounts"])
        monkeypatch.setattr(module, "contracts_col", db["contracts"])
        monkeypatch.setattr(module, "NAAM_COLLATIE", None)  # mongomock kent geen collatie
    monkeypatch.setattr(vermogen, "tax_items_col", db["tax_items"])
    monkeypatch.setattr(vermogen, "vandaag", lambda: date(2026, 12, 21))
    db["tax_items"].create_index(
        [("year", 1), ("source.type", 1), ("source.id", 1)], unique=True, partialFilterExpression={"source.id": {"$type": "objectId"}}
    )
    return db


def maak(naam="Spaarrekening", type="savings", **velden):
    return router.rekening_toevoegen(AccountWrite(name=naam, type=type, **velden))


def stand(datum, bedrag):
    return {"date": datum, "amount": bedrag}


def post(db, jaar, titel, **velden):
    doc = {
        "year": jaar, "kind": "bank", "title": titel, "status": "expected", "amount": None, "recurring": True,
        "previousId": None, "box3": None, "asset": "bank", **velden,
    }
    doc["_id"] = db["tax_items"].insert_one(doc).inserted_id
    return doc


def posten(db):
    return {p["year"]: p for p in db["tax_items"].find()}


# ---------- Standen ----------

def test_nieuwe_rekening_staat_bij_aangifte_met_de_stand_op_1_januari(huis):
    maak(balances=[stand(dag(2026, 1, 1), 1_000_00), stand(dag(2026, 12, 21), 1_500_00)])
    p = posten(huis)[2026]
    assert (p["title"], p["amount"], p["asset"], p["recurring"]) == ("Spaarrekening", 1_000_00, "bank", True)
    o = vermogen.overzicht()
    assert o["now"]["total"] == 1_500_00
    assert o["history"][0]["total"] == 1_000_00


def test_31_december_is_1_januari_van_het_jaar_erna(huis):
    r = maak(balances=[stand(dag(2026, 1, 1), 1_000_00)])
    router.stand_bijwerken(str(r["_id"]), Balance(**stand(dag(2025, 12, 31), 900_00)))
    p = posten(huis)
    assert p[2025]["box3"]["endValue"] == p[2026]["amount"] == 900_00
    assert p[2026]["previousId"] == p[2025]["_id"]
    assert huis["accounts"].find_one()["balances"] == []  # nergens dubbel bewaard


def test_volgend_jaar_neemt_de_rekening_mee(huis, monkeypatch):
    maak(balances=[stand(dag(2026, 1, 1), 1_000_00)])
    monkeypatch.setattr(vermogen, "vandaag", lambda: date(2027, 1, 5))
    vermogen.overzicht()
    p = posten(huis)
    assert p[2027]["source"]["id"] == p[2026]["source"]["id"]
    assert p[2027]["amount"] is None


def test_schuld_en_hypotheek_tellen_af_en_huis_staat_niet_bij_aangifte(huis):
    maak("Huis", "home", balances=[stand(dag(2026, 1, 1), 400_000_00)])
    maak("Hypotheek", "mortgage", balances=[stand(dag(2026, 1, 1), 250_000_00)])
    maak("Studieschuld", "debt", balances=[stand(dag(2026, 1, 1), 10_000_00)])
    nu = vermogen.overzicht()["now"]
    assert (nu["assets"], nu["debts"], nu["total"]) == (400_000_00, 260_000_00, 140_000_00)
    assert [p["title"] for p in huis["tax_items"].find()] == ["Studieschuld"]


def test_onbekende_stand_wordt_genoemd_en_toekomst_kan_niet(huis):
    r = maak()
    assert vermogen.overzicht()["now"]["missing"] == ["Spaarrekening"]
    with pytest.raises(HTTPException):
        router.stand_bijwerken(str(r["_id"]), Balance(**stand(dag(2026, 12, 31), 1)))


def test_oude_1_januari_maakt_geen_oude_belastingjaren(huis):
    maak(balances=[stand(dag(2020, 1, 1), 500_00)])
    assert list(posten(huis)) == [2026]
    assert vermogen.overzicht()["history"][-1]["date"] == dag(2020, 1, 1)


# ---------- Bestaande gegevens ----------

def test_bestaande_posten_krijgen_een_rekening_en_houden_hun_cijfers(huis):
    a = post(huis, 2025, "Jaaroverzicht spaarrekening", amount=100, counterparty="ING", box3={"accountNumber": "NL01INGB0001234567", "endValue": 200})
    post(huis, 2026, "Jaaroverzicht spaarrekening", amount=200, previousId=a["_id"])
    vermogen.overzicht()
    o = vermogen.overzicht()  # nog een keer: er komt niets bij
    assert len(o["accounts"]) == 1
    r = o["accounts"][0]
    assert (r["name"], r["type"], r["provider"], r["last4"]) == ("Spaarrekening", "savings", "ING", "4567")
    assert [(j["year"], j["start"]) for j in r["years"]] == [(2026, 200), (2025, 100)]


def test_post_hoort_bij_rekening_uit_vaste_lasten_met_dezelfde_cijfers(huis):
    rek = huis["accounts"].insert_one({"name": "Gezamenlijk", "last4": "4567", "order": 0}).inserted_id
    post(huis, 2026, "Jaaroverzicht bank", box3={"accountNumber": "NL01 INGB 0001 2345 67"})
    vermogen.koppel_posten()
    assert posten(huis)[2026]["source"]["id"] == rek
    assert huis["accounts"].count_documents({}) == 1


def test_twee_posten_in_een_jaar_met_dezelfde_naam_worden_twee_rekeningen(huis):
    post(huis, 2026, "Spaarrekening", counterparty="ING")
    post(huis, 2026, "Spaarrekening", counterparty="ASN")
    vermogen.koppel_posten()
    assert {r["name"] for r in huis["accounts"].find()} == {"Spaarrekening", "Spaarrekening (ASN)"}


def test_post_uit_vaste_lasten_wordt_geen_rekening(huis):
    post(huis, 2026, "Kluis", source={"type": "contract", "id": huis["contracts"].insert_one({}).inserted_id})
    vermogen.koppel_posten()
    assert huis["accounts"].count_documents({}) == 0


# ---------- Wijzigen ----------

def test_opheffen_stopt_volgend_jaar_en_telt_niet_meer_mee(huis, monkeypatch):
    r = maak(balances=[stand(dag(2026, 1, 1), 1_000_00)])
    router.rekening_wijzigen(str(r["_id"]), AccountUpdate(closedAt=dag(2026, 12, 1)))
    monkeypatch.setattr(vermogen, "vandaag", lambda: date(2027, 1, 5))
    o = vermogen.overzicht()
    assert list(posten(huis)) == [2026]
    assert o["now"]["total"] == 0 and o["now"]["missing"] == []
    assert o["history"][1]["total"] == 1_000_00


def test_naam_en_bank_gaan_mee_naar_aangifte(huis):
    r = maak()
    router.rekening_wijzigen(str(r["_id"]), AccountUpdate(name="Buffer", provider="ASN", number="NL01ASNB0000009876"))
    p = posten(huis)[2026]
    assert (p["title"], p["counterparty"], p["box3"]["accountNumber"]) == ("Buffer", "ASN", "NL01ASNB0000009876")


def test_schuld_blijkt_hypotheek_en_terug(huis):
    r = maak("Lening", "debt", balances=[stand(dag(2026, 1, 1), 500)])
    router.rekening_wijzigen(str(r["_id"]), AccountUpdate(type="mortgage"))
    assert posten(huis) == {}
    assert vermogen.overzicht()["now"]["debts"] == 500
    router.rekening_wijzigen(str(r["_id"]), AccountUpdate(type="debt"))
    assert posten(huis)[2026]["amount"] == 500
    assert vermogen.overzicht()["now"]["debts"] == 500


def test_samenvoegen_verhuist_contracten_en_cijfers(huis):
    oud = huis["accounts"].insert_one({"name": "ING", "order": 0}).inserted_id
    huis["contracts"].insert_one({"accountId": oud, "archivedAt": None})
    nieuw = maak("Betaalrekening", "payment", balances=[stand(dag(2026, 1, 1), 700)])
    router.rekening_samenvoegen(str(oud), AccountMerge(into=str(nieuw["_id"])))
    r, = vermogen.overzicht()["accounts"]
    assert (r["name"], r["contractCount"], r["current"]["amount"]) == ("Betaalrekening", 1, 700)


def test_samenvoegen_kiest_niet_tussen_twee_standen(huis):
    a = maak("A", balances=[stand(dag(2026, 1, 1), 1)])
    b = maak("B", balances=[stand(dag(2026, 1, 1), 2)])
    with pytest.raises(HTTPException):
        router.rekening_samenvoegen(str(a["_id"]), AccountMerge(into=str(b["_id"])))
    assert huis["accounts"].count_documents({}) == 2


def test_verwijderen_mag_niet_met_documenten(huis):
    r = maak(balances=[stand(dag(2026, 1, 1), 1)])
    met_document(huis, huis["tax_items"].find_one()["_id"])
    with pytest.raises(HTTPException):
        router.rekening_verwijderen(str(r["_id"]))
    huis["files"].delete_many({})
    router.rekening_verwijderen(str(r["_id"]))
    assert huis["accounts"].count_documents({}) == 0 and posten(huis) == {}


def test_vaste_lasten_toont_alleen_betaalrekeningen(huis):
    maak("Betaal", "payment")
    maak("Aandelen", "investment")
    assert [r["name"] for r in router.betaalrekeningen()] == ["Betaal"]
    assert belasting.tax_items_col.count_documents({}) == 2
