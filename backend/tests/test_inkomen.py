"""Rekenregels voor loondienst (modules/inkomen/regels.py)."""
import pytest
from conftest import dag

from modules.inkomen.arbeidscontract import ContractGegevens, naar_formulier
from modules.inkomen.regels import (
    belasting,
    huidig_contract,
    jaaroverzicht,
    netto,
    per_maand,
    uit_dienst,
    zzp_jaar,
)


def contract(salaris, since, **velden):
    return {
        "id": str(since.date()), "since": since, "until": None, "salary": salaris, "per": "month",
        "holidayPct": 8, "holidayMonth": 5, "yearEndPct": 0, "pension": 0, **velden,
    }


def baan(*contracten, **velden):
    return {"employer": "Test BV", "terms": list(contracten), **velden}


# ---------- Loon en vakantiegeld ----------

def test_heel_jaar_zelfde_loon():
    o = jaaroverzicht(baan(contract(300_000, dag(2020, 1, 1))), 2026)
    assert o["salary"] == 3_600_000
    assert o["holiday"] == 288_000          # 8% van 12 maanden
    assert o["gross"] == o["taxable"] == 3_888_000
    assert [m["month"] for m in o["months"] if m["holiday"]] == [5]


def test_nieuw_contract_halverwege():
    # € 3.000 tot en met juni, daarna € 3.500. Het vakantiegeld in mei gaat nog over het oude loon.
    o = jaaroverzicht(baan(contract(300_000, dag(2020, 1, 1)), contract(350_000, dag(2026, 7, 1))), 2026)
    assert o["salary"] == 6 * 300_000 + 6 * 350_000
    assert o["holiday"] == 288_000
    # In mei 2027: 2 maanden oud loon (mei, juni) en 10 maanden nieuw
    volgend = jaaroverzicht(baan(contract(300_000, dag(2020, 1, 1)), contract(350_000, dag(2026, 7, 1))), 2027)
    assert volgend["holiday"] == round((2 * 300_000 + 10 * 350_000) * 0.08)


def test_contract_midden_in_de_maand_telt_per_dag():
    o = jaaroverzicht(baan(contract(300_000, dag(2026, 4, 16))), 2026)
    assert o["months"][2]["salary"] == 0
    assert o["months"][3]["salary"] == 150_000  # 15 van de 30 dagen


def test_eerste_jaar_krijgt_alleen_opgebouwd_vakantiegeld():
    o = jaaroverzicht(baan(contract(300_000, dag(2026, 1, 1))), 2026)
    assert o["holiday"] == 96_000  # januari t/m april


def test_al_langer_in_dienst_dan_het_oudste_contract():
    o = jaaroverzicht(baan(contract(300_000, dag(2026, 1, 1)), startDate=dag(2019, 3, 1)), 2026)
    assert o["holiday"] == 288_000


def test_vakantiegeld_elke_maand():
    o = jaaroverzicht(baan(contract(300_000, dag(2026, 1, 1), holidayMonth=None)), 2026)
    assert o["holiday"] == 288_000
    assert all(m["holiday"] == 24_000 for m in o["months"])


def test_per_vier_weken():
    o = jaaroverzicht(baan(contract(300_000, dag(2020, 1, 1), per="4weeks", pension=10_000)), 2026)
    assert o["salary"] == 13 * 300_000
    assert o["pension"] == 13 * 10_000


def test_uit_dienst_rekent_af():
    b = baan(contract(300_000, dag(2020, 1, 1), until=dag(2026, 8, 31), yearEndPct=5))
    o = jaaroverzicht(b, 2026)
    assert o["salary"] == 8 * 300_000
    assert o["holiday"] == 288_000 + 4 * 24_000      # mei, en de opbouw van mei t/m augustus
    assert o["months"][7]["holiday"] == 96_000
    assert o["months"][7]["yearEnd"] == o["yearEnd"] == 8 * 15_000
    assert jaaroverzicht(b, 2027)["gross"] == 0
    assert str(uit_dienst(b)) == "2026-08-31"


def test_eindejaarsuitkering_bonus_en_pensioen():
    b = baan(
        contract(300_000, dag(2020, 1, 1), yearEndPct=8.33, pension=15_000),
        bonuses=[{"name": "Bonus", "amount": 200_000, "date": dag(2026, 3, 1)}, {"name": "Oud", "amount": 1, "date": dag(2025, 3, 1)}],
    )
    o = jaaroverzicht(b, 2026)
    assert o["yearEnd"] == 299_880
    assert o["months"][11]["yearEnd"] == 299_880
    assert o["bonus"] == 200_000 and o["months"][2]["bonus"] == 200_000
    assert o["taxable"] == o["gross"] - 180_000


def test_tijdelijk_contract_met_gat_ertussen():
    b = baan(contract(300_000, dag(2026, 1, 1), until=dag(2026, 3, 31)), contract(300_000, dag(2026, 6, 1)))
    o = jaaroverzicht(b, 2026)
    assert [bool(m["salary"]) for m in o["months"]] == [True] * 3 + [False] * 2 + [True] * 7


def test_huidig_contract():
    oud, nieuw = contract(1, dag(2020, 1, 1)), contract(2, dag(2027, 1, 1))
    b = baan(oud, nieuw)
    assert huidig_contract(b, dag(2026, 12, 21).date()) is oud
    assert huidig_contract(b, dag(2027, 1, 1).date()) is nieuw
    assert huidig_contract(baan(nieuw), dag(2026, 1, 1).date()) is nieuw


# ---------- Netto ----------

def test_belasting_2026_met_de_hand_nagerekend():
    # € 40.000: 38.883 × 35,75% + 1.117 × 37,56% = 14.320,22
    # algemene heffingskorting 3.115 − 10.264 × 6,398% = 2.458,31; arbeidskorting 5.300 + 14.155 × 1,95% = 5.576,02
    assert belasting(4_000_000, 2026) == pytest.approx(628_589, abs=2)


def test_belasting_grenzen():
    assert belasting(0, 2026) == 0
    assert belasting(500_000, 2026) == 0            # heffingskortingen zijn hoger dan de belasting
    # Boven alle afbouwgrenzen blijven er geen kortingen over
    assert belasting(20_000_000, 2027) == round((39_337 * .3584 + (80_819 - 39_337) * .3802 + (200_000 - 80_819) * .495) * 100)
    assert belasting(4_000_000, 2019) is None


def test_netto_vakantiegeld():
    t = {"taxable": 3_888_000, "holiday": 288_000}
    n = netto(t, 2026)
    assert n["year"] == 3_888_000 - n["tax"]
    assert 0 < n["holiday"] < 288_000
    assert netto(t, 2019) is None


def test_per_maand_telt_wat_nu_loopt():
    nu = dag(2026, 12, 21).date()
    vast = baan(contract(300_000, dag(2024, 1, 1), pension=10_000), contract(350_000, dag(2027, 1, 1)))
    weg = baan(contract(200_000, dag(2024, 1, 1), until=dag(2026, 6, 30)))
    m = per_maand([vast, weg], nu)
    assert m["gross"] == 300_000            # niet het loon van volgend jaar, en niet de oude baan
    assert m["net"] == round(290_000 - belasting(290_000 * 12, 2026) / 12)
    assert per_maand([weg], nu) == {"gross": 0, "net": 0}


def test_per_maand_met_maandelijks_vakantiegeld():
    b = baan(contract(100_000, dag(2024, 1, 1), per="4weeks", holidayMonth=None))
    assert per_maand([b], dag(2026, 12, 21).date())["gross"] == 117_000   # 13/12 en 8% erbij


# ---------- Contract gelezen door Claude ----------

def test_gelezen_contract_wordt_schoon():
    leeg = dict.fromkeys(ContractGegevens.model_fields)
    uit = naar_formulier(ContractGegevens(**{
        **leeg, "employer": " Test BV ", "since": "2027-01-01", "until": "onzin", "salary": 3250.5,
        "holidayMonth": 13, "holidayMonthly": False, "hours": 36,
    }))
    assert uit["employer"] == "Test BV"
    assert uit["since"] == "2027-01-01T00:00:00Z" and uit["until"] is None
    assert uit["salary"] == 325_050 and uit["per"] == "month"
    assert uit["holidayMonth"] is None


# ---------- Eigen onderneming (ZZP) ----------

def test_zzp_jaar():
    b = {"entries": [
        {"kind": "revenue", "amount": 50_000, "date": dag(2026, 1, 1)},
        {"kind": "cost", "amount": 60_000, "date": dag(2026, 12, 31)},
        {"kind": "revenue", "amount": 1, "date": dag(2025, 12, 31)},
    ]}
    assert zzp_jaar(b, 2026) == {"revenue": 50_000, "costs": 60_000, "profit": -10_000, "count": 2}
    assert zzp_jaar({}, 2026)["count"] == 0
