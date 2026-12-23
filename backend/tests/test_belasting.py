"""Rekenregels van Belasting (modules/aangifte/regels.py): ZZP, doorzetten naar volgend jaar, box 3 en
de koppeling met Vaste lasten. De database-functies draaien op mongomock (zie conftest.db)."""
from datetime import date

import pytest
from bson import ObjectId
from conftest import dag

from modules.aangifte.regels import (
    herinnering,
    koppel_banen,
    koppel_bedrijven,
    koppel_contracten,
    met_verwachting,
    schuif_door,
    zet_klaar,
    zzp_status,
    zzp_stukken,
    zzp_winst,
)

# ---------- Eigen onderneming (ZZP) ----------

@pytest.mark.parametrize("business, stukken", [
    ({"form": "other"}, ["results", "vat1", "vat2", "vat3", "vat4"]),
    ({"form": "enterprise"}, ["results", "balance", "vat1", "vat2", "vat3", "vat4"]),
    ({"form": "other", "kor": True}, ["results"]),
    ({"form": "enterprise", "kor": True}, ["results", "balance"]),
])
def test_zzp_stukken(business, stukken):
    assert zzp_stukken(business) == stukken


def zzp(**business):
    return {"kind": "income", "income": "business", "status": "expected", "business": business}


def test_zzp_status_pas_binnen_als_alles_er_is():
    alles = ["results", "vat1", "vat2", "vat3", "vat4"]
    assert zzp_status(zzp(form="other", revenue=5000, costs=1000, received=alles)) == "received"
    assert zzp_status(zzp(form="other", revenue=5000, costs=1000, received=alles[:-1])) == "expected"
    assert zzp_status(zzp(form="other", revenue=5000, received=alles)) == "expected"  # kosten leeg
    assert zzp_status(zzp(form="other", revenue=5000, costs=0, kor=True, received=["results"])) == "received"


def test_zzp_status_niet_voor_andere_posten_of_niet_nodig():
    assert zzp_status({"kind": "income", "income": "salary"}) is None
    assert zzp_status({"kind": "bank"}) is None
    assert zzp_status({**zzp(form="other"), "status": "skipped"}) is None
    assert zzp_status({"kind": "income", "income": "business"}) is None


def test_zzp_winst():
    assert zzp_winst(zzp(revenue=10_000, costs=2500)) == 7500
    assert zzp_winst(zzp(revenue=1000, costs=2500)) == 0  # verlies telt als 0
    assert zzp_winst(zzp(revenue=1000)) is None
    assert zzp_winst({"kind": "income", "income": "salary", "business": {"revenue": 1, "costs": 0}}) is None


# ---------- Herinnering (zonder database) ----------

@pytest.mark.parametrize("op", [date(2027, 1, 3), date(2027, 2, 8), date(2027, 3, 8), date(2027, 4, 1)])
def test_herinnering_alleen_eerste_week_van_februari_en_maart(op):
    assert herinnering(op) is None


def test_herinnering_noemt_wat_er_nog_ontbreekt(db):
    for titel in ["F", "B", "A", "D", "C", "E"]:
        db.tax_items.insert_one({"year": 2026, "title": titel, "status": "expected", "kind": "other"})
    db.tax_items.insert_one({"year": 2026, "title": "Al binnen", "status": "received", "kind": "other"})
    sleutel, titel, tekst = herinnering(date(2027, 2, 1))
    assert sleutel == "2026:februari"
    assert titel == "Belasting 2026: nog 6 stukken verwacht"
    assert tekst == "A, B, C, D en nog 2"


def test_herinnering_niets_als_alles_binnen_is(db):
    db.tax_items.insert_one({"year": 2026, "title": "X", "status": "received", "kind": "other"})
    assert herinnering(date(2027, 3, 7)) is None


# ---------- Terugkerende posten doorzetten ----------

def test_zet_klaar_zonder_posten(db):
    assert zet_klaar(2026, 2026) == 0


def test_zet_klaar_neemt_vaste_gegevens_mee_en_niet_de_cijfers(db):
    bron = db.tax_items.insert_one({
        "year": 2025, "kind": "bank", "title": "Spaarrekening", "counterparty": "Bank", "recurring": True,
        "periodic": False, "notes": "n", "asset": "bank", "amount": 100_000, "date": dag(2025, 1, 1),
        "status": "received", "documents": [{"id": 1}],
        "box3": {"accountNumber": "NL01BANK0123456789", "endValue": 120_000, "interest": 500},
    }).inserted_id
    db.tax_items.insert_one({"year": 2025, "kind": "care", "title": "Tandarts", "recurring": False})

    assert zet_klaar(2026, 2026) == 1
    nieuw = db.tax_items.find_one({"year": 2026})
    assert nieuw["sourceId"] == bron
    assert (nieuw["title"], nieuw["counterparty"], nieuw["notes"], nieuw["asset"]) == ("Spaarrekening", "Bank", "n", "bank")
    assert nieuw["recurring"] is True
    assert (nieuw["amount"], nieuw["date"], nieuw["status"], nieuw["documents"]) == (None, None, "expected", [])
    assert nieuw["box3"] == {"accountNumber": "NL01BANK0123456789"}
    assert nieuw["business"] is None


def test_zet_klaar_slaat_jaren_niet_over(db):
    db.tax_items.insert_one({"year": 2024, "kind": "home", "title": "WOZ", "recurring": True})
    assert zet_klaar(2026, 2026) == 2
    assert sorted(p["year"] for p in db.tax_items.find()) == [2024, 2025, 2026]
    # 2026 komt van 2025, niet rechtstreeks van 2024
    p25 = db.tax_items.find_one({"year": 2025})
    assert db.tax_items.find_one({"year": 2026})["sourceId"] == p25["_id"]


def test_zet_klaar_twee_keer_geeft_geen_dubbele(db):
    db.tax_items.insert_one({"year": 2025, "kind": "home", "title": "WOZ", "recurring": True})
    assert zet_klaar(2026, 2026) == 1
    assert zet_klaar(2026, 2026) == 0
    assert db.tax_items.count_documents({"year": 2026}) == 1


def test_zet_klaar_niet_verder_dan_het_huidige_jaar(db):
    db.tax_items.insert_one({"year": 2025, "kind": "home", "title": "WOZ", "recurring": True})
    assert zet_klaar(2028, 2026) == 1
    assert db.tax_items.count_documents({"year": {"$gt": 2026}}) == 0


def test_zet_klaar_onderneming_vaste_gegevens(db):
    db.tax_items.insert_one({
        "year": 2025, "kind": "income", "income": "business", "title": "Mijn bedrijf", "recurring": True,
        "business": {"form": "enterprise", "kvk": "12345678", "kor": None, "revenue": 50_000, "costs": 10_000,
                     "received": ["results", "balance"]},
    })
    zet_klaar(2026, 2026)
    assert db.tax_items.find_one({"year": 2026})["business"] == {
        "form": "enterprise", "kvk": "12345678", "kor": False, "received": [],
    }


# ---------- Box 3: stand op 31 december = stand op 1 januari erna ----------

def rekening(db, eind=None, begin_erna=None):
    bron = db.tax_items.insert_one({"year": 2025, "kind": "bank", "recurring": True,
                                    "box3": {"accountNumber": "NL01", "endValue": eind}}).inserted_id
    erna = db.tax_items.insert_one({"year": 2026, "kind": "bank", "sourceId": bron, "amount": begin_erna,
                                    "box3": {"accountNumber": "NL01"}}).inserted_id
    return bron, erna


def test_schuif_door_eindstand_vult_beginstand_erna(db):
    bron, erna = rekening(db, eind=120_000)
    schuif_door(2025)
    assert db.tax_items.find_one({"_id": erna})["amount"] == 120_000


def test_schuif_door_beginstand_vult_eindstand_ervoor(db):
    bron, erna = rekening(db, begin_erna=130_000)
    schuif_door(2026)  # vanaf het jaar erna gezien werkt het ook
    assert db.tax_items.find_one({"_id": bron})["box3"] == {"accountNumber": "NL01", "endValue": 130_000}


def test_schuif_door_overschrijft_niets_wat_al_ingevuld_is(db):
    bron, erna = rekening(db, eind=120_000, begin_erna=119_000)
    schuif_door(2025)
    assert db.tax_items.find_one({"_id": erna})["amount"] == 119_000
    assert db.tax_items.find_one({"_id": bron})["box3"]["endValue"] == 120_000


def test_schuif_door_alleen_bezit_en_schulden(db):
    bron = db.tax_items.insert_one({"year": 2025, "kind": "home", "box3": {"endValue": 5}}).inserted_id
    erna = db.tax_items.insert_one({"year": 2026, "kind": "home", "sourceId": bron, "amount": None}).inserted_id
    schuif_door(2025)
    assert db.tax_items.find_one({"_id": erna})["amount"] is None


# ---------- Koppeling met Vaste lasten ----------

def gift_contract(db, **velden):
    return db.contracts.insert_one({
        "name": "Goed doel", "provider": "Stichting", "taxKind": "gift",
        "prices": [{"amount": 1000, "per": "month", "since": dag(2025, 1, 1)}],
        "taxGift": {"anbi": True, "rsin": "123456789"}, "taxPeriodic": True,
        **velden,
    }).inserted_id


def test_koppel_contracten_maakt_post_met_jaarbedrag(db):
    cid = gift_contract(db, archivedAt=dag(2026, 7, 1))
    koppel_contracten(2026, 2026)
    post = db.tax_items.find_one({"year": 2026, "contractId": cid})
    assert post["amount"] == post["calculatedAmount"] == 6000  # januari t/m juni
    assert (post["kind"], post["title"], post["counterparty"], post["linked"]) == ("gift", "Goed doel", "Stichting", True)
    assert post["gift"] == {"anbi": True, "rsin": "123456789"} and post["periodic"] is True
    assert post["status"] == "expected" and post["amountOverride"] is False


def test_koppel_contracten_bedrag_volgt_het_contract(db):
    cid = gift_contract(db)
    koppel_contracten(2026, 2026)
    db.contracts.update_one({"_id": cid}, {"$push": {"prices": {"amount": 2000, "per": "month", "since": dag(2026, 7, 1)}}})
    koppel_contracten(2026, 2026)
    assert db.tax_items.find_one({"contractId": cid})["amount"] == 6 * 1000 + 6 * 2000
    assert db.tax_items.count_documents({"contractId": cid}) == 1


def test_koppel_contracten_bedrag_van_jaaropgave_gaat_voor(db):
    cid = gift_contract(db)
    koppel_contracten(2026, 2026)
    db.tax_items.update_one({"contractId": cid}, {"$set": {"amount": 11_500, "amountOverride": True, "title": "Eigen titel"}})
    koppel_contracten(2026, 2026)
    post = db.tax_items.find_one({"contractId": cid})
    assert post["amount"] == 11_500
    assert post["calculatedAmount"] == 12_000
    assert post["title"] == "Eigen titel"  # titel is van jou


def test_koppel_contracten_post_verdwijnt_als_contract_niet_meer_meetelt(db):
    cid = gift_contract(db)
    koppel_contracten(2026, 2026)
    db.contracts.update_one({"_id": cid}, {"$set": {"taxKind": None}})
    koppel_contracten(2026, 2026)
    assert db.tax_items.count_documents({}) == 0


def test_koppel_contracten_post_met_documenten_blijft_staan(db):
    cid = gift_contract(db)
    koppel_contracten(2026, 2026)
    db.tax_items.update_one({"contractId": cid}, {"$set": {"documents": [{"id": ObjectId()}]}})
    db.contracts.update_one({"_id": cid}, {"$set": {"taxKind": None}})
    koppel_contracten(2026, 2026)
    post = db.tax_items.find_one({"contractId": cid})
    assert post["linked"] is False and post["amount"] == 12_000
    # weer aanzetten: dezelfde post
    db.contracts.update_one({"_id": cid}, {"$set": {"taxKind": "gift"}})
    koppel_contracten(2026, 2026)
    assert db.tax_items.count_documents({"contractId": cid}) == 1
    assert db.tax_items.find_one({"contractId": cid})["linked"] is True


def test_koppel_contracten_niet_als_het_dat_jaar_niets_kostte(db):
    gift_contract(db, startDate=dag(2027, 1, 1), prices=[{"amount": 1000, "per": "month", "since": dag(2027, 1, 1)}])
    gift_contract(db, archivedAt=dag(2026, 1, 1))
    koppel_contracten(2026, 2026)
    assert db.tax_items.count_documents({}) == 0


def test_koppel_contracten_niet_voor_een_toekomstig_jaar(db):
    gift_contract(db)
    koppel_contracten(2027, 2026)
    assert db.tax_items.count_documents({}) == 0


def test_koppel_contracten_andere_soort_zonder_giftgegevens(db):
    cid = db.contracts.insert_one({"name": "Zorgverzekering", "taxKind": "care",
                                   "prices": [{"amount": 15_000, "per": "month", "since": dag(2025, 1, 1)}]}).inserted_id
    koppel_contracten(2026, 2026)
    post = db.tax_items.find_one({"contractId": cid})
    assert post["kind"] == "care" and post["amount"] == 180_000
    assert post["periodic"] is False and "gift" not in post


# ---------- Jaaropgave per loondienst ----------

def _baan(db, werkgever="Voorbeeld BV", **velden):
    contract = {"id": "1", "since": dag(2025, 1, 1), "until": None, "salary": 300_000, "per": "month",
                "holidayPct": 8, "holidayMonth": 5, "yearEndPct": 0, "pension": 10_000, **velden}
    return db.jobs.insert_one({"employer": werkgever, "terms": [contract], "bonuses": []}).inserted_id


def test_loondienst_zet_jaaropgave_klaar_met_verwacht_loon(db):
    baan = _baan(db)
    koppel_banen(2026, 2026)
    koppel_banen(2026, 2026)
    post, = met_verwachting(list(db.tax_items.find()))
    assert (post["jobId"], post["counterparty"], post["status"]) == (baan, "Voorbeeld BV", "expected")
    assert post["expectedAmount"] == 3_600_000 + 288_000 - 120_000


def test_loondienst_neemt_bestaande_post_over(db):
    bestaand = db.tax_items.insert_one({
        "year": 2026, "kind": "income", "title": "Jaaropgave Voorbeeld BV", "recurring": True, "amount": 5, "documents": [],
    }).inserted_id
    baan = _baan(db)
    koppel_banen(2026, 2026)
    post, = db.tax_items.find()
    assert (post["_id"], post["jobId"], post["amount"], post["recurring"]) == (bestaand, baan, 5, False)


def test_geen_jaaropgave_na_uit_dienst_of_verwijderen(db):
    baan = _baan(db, until=dag(2025, 12, 31), holidayMonth=None)
    koppel_banen(2026, 2026)
    assert db.tax_items.count_documents({}) == 0
    db.jobs.update_one({"_id": baan}, {"$set": {"taxSkip": [2025]}})
    koppel_banen(2025, 2026)
    assert db.tax_items.count_documents({}) == 0


# ---------- Cijfers van een eigen onderneming (Inkomen) ----------

def _boeking(soort, bedrag, datum):
    return {"id": str(ObjectId()), "kind": soort, "amount": bedrag, "date": datum}


def _bedrijf(db, *boekingen, naam="Klusbedrijf", **velden):
    return db.businesses.insert_one({"name": naam, "form": "other", "kvk": "123", "kor": True, "entries": list(boekingen), **velden}).inserted_id


def _zzp_post(db, **velden):
    return db.tax_items.insert_one({
        "year": 2026, "kind": "income", "income": "business", "title": "Mijn ZZP", "status": "expected",
        "recurring": True, "documents": [], **velden,
    }).inserted_id


def test_onderneming_telt_bedragen_op_en_volgt_ze(db):
    bid = _bedrijf(db, _boeking("revenue", 50_000, dag(2026, 3, 1)), _boeking("cost", 12_000, dag(2026, 4, 1)),
                   _boeking("revenue", 99_000, dag(2025, 12, 31)))
    koppel_bedrijven(2026, 2026)
    db.businesses.update_one({"_id": bid}, {"$push": {"entries": _boeking("revenue", 10_000, dag(2026, 5, 1))}})
    koppel_bedrijven(2026, 2026)
    post, = db.tax_items.find()
    assert (post["businessId"], post["counterparty"], post["amount"], post["status"]) == (bid, "Klusbedrijf", 48_000, "expected")
    assert post["business"] == {"revenue": 60_000, "costs": 12_000, "form": "other", "kvk": "123", "kor": True, "received": []}


def test_onderneming_zonder_bedragen_geen_post(db):
    bid = _bedrijf(db)
    koppel_bedrijven(2026, 2026)
    assert db.tax_items.count_documents({}) == 0
    db.businesses.update_one({"_id": bid}, {"$set": {"entries": [_boeking("revenue", 1, dag(2026, 1, 1))]}})
    koppel_bedrijven(2026, 2026)
    assert db.tax_items.count_documents({}) == 1
    db.businesses.update_one({"_id": bid}, {"$set": {"entries": []}})
    koppel_bedrijven(2026, 2026)
    assert db.tax_items.count_documents({}) == 0


def test_onderneming_neemt_bestaande_post_over_met_eigen_cijfers(db):
    pid = _zzp_post(db, amount=70_000, business={"revenue": 80_000, "costs": 10_000, "received": ["results"]})
    _bedrijf(db, _boeking("revenue", 50_000, dag(2026, 3, 1)))
    koppel_bedrijven(2026, 2026)
    koppel_bedrijven(2026, 2026)
    post, = db.tax_items.find()
    assert (post["_id"], post["title"], post["amount"], post["amountOverride"], post["recurring"]) == (pid, "Mijn ZZP", 70_000, True, False)
    assert post["calculatedBusiness"] == {"revenue": 50_000, "costs": 0}
    assert post["business"]["received"] == ["results"]


def test_onderneming_vult_een_lege_bestaande_post(db):
    pid = _zzp_post(db)
    _bedrijf(db, _boeking("revenue", 50_000, dag(2026, 3, 1)))
    koppel_bedrijven(2026, 2026)
    post, = db.tax_items.find()
    assert (post["_id"], post["amount"], post["amountOverride"]) == (pid, 50_000, False)


def test_twee_ondernemingen_koppelen_alleen_op_naam(db):
    pid = _zzp_post(db, counterparty="Studio Twee")
    _bedrijf(db, _boeking("revenue", 1000, dag(2026, 1, 1)))
    twee = _bedrijf(db, _boeking("revenue", 2000, dag(2026, 1, 1)), naam="Studio Twee")
    koppel_bedrijven(2026, 2026)
    assert db.tax_items.count_documents({}) == 2
    assert db.tax_items.find_one({"businessId": twee})["_id"] == pid


def test_onderneming_verwijderde_post_blijft_weg(db):
    _bedrijf(db, _boeking("revenue", 1000, dag(2026, 1, 1)), taxSkip=[2026])
    koppel_bedrijven(2026, 2026)
    assert db.tax_items.count_documents({}) == 0


def test_onderneming_binnen_als_alle_stukken_er_zijn(db):
    _bedrijf(db, _boeking("revenue", 1000, dag(2026, 1, 1)))
    koppel_bedrijven(2026, 2026)
    db.tax_items.update_one({}, {"$set": {"business.received": ["results"]}})
    koppel_bedrijven(2026, 2026)
    assert db.tax_items.find_one()["status"] == "received"
