"""Rekenregels van Vaste lasten (modules/lasten/regels.py)."""
from datetime import date, datetime, timedelta, timezone

import pytest
from conftest import dag

from kern.datum import als_dag
from modules.lasten.regels import (
    huidige_prijs,
    kosten_in_jaar,
    loopt_nog,
    meldingen_voor,
    opzeggen_voor,
    per_maand,
    volgende_einde,
)


def prijs(centen, per="month", since=dag(2020, 1, 1)):
    return {"amount": centen, "per": per, "since": since}


def contract(*prijzen, **velden):
    return {"prices": list(prijzen), **velden}


# ---------- Datums ----------

def test_als_dag_rekent_in_nederlandse_tijd():
    # 31 januari 23:30 UTC is in Amsterdam al 1 februari
    assert als_dag(datetime(2026, 1, 31, 23, 30, tzinfo=timezone.utc)) == date(2026, 2, 1)
    # zomertijd: 22:30 UTC is 00:30 de volgende dag
    assert als_dag(datetime(2026, 7, 31, 22, 30, tzinfo=timezone.utc)) == date(2026, 8, 1)


def test_als_dag_zonder_tijdzone_is_utc():
    assert als_dag(datetime(2026, 3, 1)) == date(2026, 3, 1)
    assert als_dag(None) is None
    assert als_dag(date(2026, 3, 1)) == date(2026, 3, 1)


# ---------- Kosten in een jaar: een maand telt als het contract er één dag in liep ----------

def test_heel_jaar_per_maand():
    assert kosten_in_jaar(contract(prijs(1000)), 2026) == 12_000


def test_begonnen_op_30_januari_telt_januari_mee():
    c = contract(prijs(1000, since=dag(2026, 1, 30)), startDate=dag(2026, 1, 30))
    assert kosten_in_jaar(c, 2026) == 12_000


def test_begonnen_op_1_februari_telt_januari_niet():
    c = contract(prijs(1000, since=dag(2026, 2, 1)), startDate=dag(2026, 2, 1))
    assert kosten_in_jaar(c, 2026) == 11_000


def test_begonnen_op_31_december():
    c = contract(prijs(1000, since=dag(2026, 12, 31)), startDate=dag(2026, 12, 31))
    assert kosten_in_jaar(c, 2026) == 1000
    assert kosten_in_jaar(c, 2025) == 0


def test_opgezegd_per_1_januari_telt_januari_niet():
    c = contract(prijs(1000), archivedAt=dag(2026, 1, 1))
    assert kosten_in_jaar(c, 2026) == 0
    assert kosten_in_jaar(c, 2025) == 12_000


def test_opgezegd_per_2_januari_telt_januari_wel():
    c = contract(prijs(1000), archivedAt=dag(2026, 1, 2))
    assert kosten_in_jaar(c, 2026) == 1000


def test_opgezegd_halverwege_de_maand_telt_die_maand_mee():
    c = contract(prijs(1000), archivedAt=dag(2026, 6, 15))
    assert kosten_in_jaar(c, 2026) == 6000


def test_stopt_op_einddatum():
    c = contract(prijs(1000), renewal="ends", endDate=dag(2026, 6, 15))
    assert kosten_in_jaar(c, 2026) == 6000


def test_einddatum_telt_niet_bij_stilzwijgend_verlengen():
    c = contract(prijs(1000), renewal="renews", endDate=dag(2026, 6, 15))
    assert kosten_in_jaar(c, 2026) == 12_000


def test_beeindigd_gaat_voor_einddatum():
    c = contract(prijs(1000), renewal="ends", endDate=dag(2026, 12, 31), archivedAt=dag(2026, 4, 1))
    assert kosten_in_jaar(c, 2026) == 3000


def test_per_jaar_en_per_kwartaal_worden_naar_maanden_omgerekend():
    assert kosten_in_jaar(contract(prijs(12_000, "year")), 2026) == 12_000
    assert kosten_in_jaar(contract(prijs(3000, "quarter")), 2026) == 12_000
    # half jaar van een jaarbedrag
    c = contract(prijs(12_000, "year", since=dag(2026, 7, 1)), startDate=dag(2026, 7, 1))
    assert kosten_in_jaar(c, 2026) == 6000


def test_afronden_op_hele_centen():
    # € 100 per jaar = 833,33 cent per maand; 12 maanden is weer precies € 100
    assert kosten_in_jaar(contract(prijs(10_000, "year")), 2026) == 10_000
    # 5 maanden: 4166,67 → 4167
    c = contract(prijs(10_000, "year"), archivedAt=dag(2026, 6, 1))
    assert kosten_in_jaar(c, 2026) == 4167


def test_nieuw_bedrag_per_1_juli():
    c = contract(prijs(1000), prijs(1500, since=dag(2026, 7, 1)))
    assert kosten_in_jaar(c, 2026) == 6 * 1000 + 6 * 1500


def test_nieuw_bedrag_halverwege_de_maand_geldt_vanaf_de_maand_erna():
    # Het bedrag van de eerste van de maand telt: juli nog het oude bedrag
    c = contract(prijs(1000), prijs(1500, since=dag(2026, 7, 15)))
    assert kosten_in_jaar(c, 2026) == 7 * 1000 + 5 * 1500


def test_volgorde_van_bedragen_maakt_niet_uit():
    c = contract(prijs(1500, since=dag(2026, 7, 1)), prijs(1000))
    assert kosten_in_jaar(c, 2026) == 15_000


def test_begin_later_in_de_maand_gebruikt_bedrag_van_de_startdag():
    c = contract(prijs(1000, since=dag(2026, 3, 1)), prijs(2000, since=dag(2026, 3, 20)), startDate=dag(2026, 3, 20))
    assert kosten_in_jaar(c, 2026) == 10 * 2000


def test_eerste_bedrag_pas_later_in_de_startmaand():
    # Start 1 maart, maar het bedrag gaat pas 20 maart in: maart telt met dat bedrag
    c = contract(prijs(1000, since=dag(2026, 3, 20)), startDate=dag(2026, 3, 1))
    assert kosten_in_jaar(c, 2026) == 10 * 1000


def test_zonder_startdatum_vanaf_het_eerste_bedrag():
    c = contract(prijs(1000, since=dag(2026, 10, 5)))
    assert kosten_in_jaar(c, 2026) == 3000


def test_zonder_bedragen_niets():
    assert kosten_in_jaar(contract(), 2026) == 0
    assert kosten_in_jaar({}, 2026) == 0


def test_start_net_voor_middernacht_utc_is_volgende_dag_in_nederland():
    # 31 jan 23:30 UTC = 1 feb in Amsterdam: januari liep het nog niet
    start = datetime(2026, 1, 31, 23, 30, tzinfo=timezone.utc)
    c = contract(prijs(1000, since=start), startDate=start)
    assert kosten_in_jaar(c, 2026) == 11_000


# ---------- Huidig bedrag en per maand ----------

def test_huidige_prijs_is_de_laatste_die_al_ingegaan_is():
    oud, nieuw, later = prijs(1000), prijs(1200, since=dag(2026, 1, 1)), prijs(1500, since=dag(2027, 1, 1))
    assert huidige_prijs([later, oud, nieuw], op=date(2026, 6, 1)) is nieuw
    assert huidige_prijs([later, oud, nieuw], op=date(2027, 1, 1)) is later


def test_huidige_prijs_alles_nog_in_de_toekomst_geeft_de_eerste():
    a, b = prijs(1000, since=dag(2027, 1, 1)), prijs(2000, since=dag(2028, 1, 1))
    assert huidige_prijs([b, a], op=date(2026, 6, 1)) is a
    assert huidige_prijs([]) is None


def test_per_maand():
    assert per_maand(prijs(1000)) == 1000
    assert per_maand(prijs(3000, "quarter")) == 1000
    assert per_maand(prijs(10_000, "year")) == 833
    assert per_maand(None) == 0


def test_loopt_nog():
    nu = datetime.now(timezone.utc)
    assert loopt_nog({})
    assert loopt_nog({"archivedAt": None})
    assert loopt_nog({"archivedAt": nu + timedelta(days=30)})  # opgezegd per een latere datum
    assert not loopt_nog({"archivedAt": nu - timedelta(days=1)})
    assert not loopt_nog({"archivedAt": (nu - timedelta(days=1)).replace(tzinfo=None)})


# ---------- Einddatum en opzegdeadline ----------

def test_per_maand_opzegbaar_heeft_geen_einde():
    c = {"renewal": "monthly", "endDate": dag(2026, 6, 1)}
    assert volgende_einde(c) is None
    assert opzeggen_voor(c) is None
    assert volgende_einde({"renewal": "renews", "endDate": None}) is None


def test_stopt_einddatum_blijft_ook_als_die_voorbij_is():
    c = {"renewal": "ends", "endDate": dag(2025, 6, 1)}
    assert volgende_einde(c, op=date(2026, 6, 1)) == date(2025, 6, 1)


def test_stilzwijgend_verlengen_schuift_door_tot_vandaag():
    c = {"renewal": "renews", "endDate": dag(2024, 6, 1), "renewEvery": 1, "renewUnit": "years"}
    assert volgende_einde(c, op=date(2026, 5, 31)) == date(2026, 6, 1)
    assert volgende_einde(c, op=date(2026, 6, 1)) == date(2026, 6, 1)
    assert volgende_einde(c, op=date(2026, 6, 2)) == date(2027, 6, 1)


def test_verlengen_per_maand_vanaf_31_januari_blijft_op_de_laatste_dag():
    c = {"renewal": "renews", "endDate": dag(2026, 1, 31), "renewEvery": 1, "renewUnit": "months"}
    assert volgende_einde(c, op=date(2026, 2, 15)) == date(2026, 2, 28)
    assert volgende_einde(c, op=date(2026, 3, 1)) == date(2026, 3, 31)  # niet 28 maart


def test_verlengen_zonder_periode_is_een_jaar():
    c = {"renewal": "renews", "endDate": dag(2025, 3, 1)}
    assert volgende_einde(c, op=date(2026, 1, 1)) == date(2026, 3, 1)


def test_opzeggen_voor_bij_stoppen():
    c = {"renewal": "ends", "endDate": dag(2026, 6, 1), "noticeEvery": 1, "noticeUnit": "months"}
    assert opzeggen_voor(c) == date(2026, 5, 1)
    assert opzeggen_voor({"renewal": "ends", "endDate": dag(2026, 6, 1)}) == date(2026, 6, 1)


def test_opzeggen_voor_bij_verlengen_neemt_volgende_ronde_als_deadline_voorbij_is():
    c = {"renewal": "renews", "endDate": dag(2025, 6, 1), "renewEvery": 1, "renewUnit": "years",
         "noticeEvery": 1, "noticeUnit": "months"}
    assert opzeggen_voor(c, op=date(2026, 4, 15)) == date(2026, 5, 1)
    assert opzeggen_voor(c, op=date(2026, 5, 1)) == date(2026, 5, 1)  # laatste dag kan nog
    assert opzeggen_voor(c, op=date(2026, 5, 2)) == date(2027, 5, 1)


# ---------- Ochtendmelding ----------

OPZEGBAAR = {"renewal": "renews", "endDate": dag(2025, 6, 1), "renewEvery": 1, "renewUnit": "years",
             "noticeEvery": 1, "noticeUnit": "months"}


@pytest.mark.parametrize("op, verwacht", [
    (date(2026, 4, 16), []),  # 15 dagen ervoor: nog niet
    (date(2026, 4, 17), [("opzeg:2026-05-01", "opzeggen vóór 1 mei")]),
    (date(2026, 5, 1), [("opzeg:2026-05-01", "vandaag laatste dag om op te zeggen")]),
])
def test_melding_opzeggen(op, verwacht):
    assert meldingen_voor(dict(OPZEGBAAR), op) == verwacht


def test_melding_maar_een_keer():
    c = {**OPZEGBAAR, "notified": ["opzeg:2026-05-01"]}
    assert meldingen_voor(c, date(2026, 4, 20)) == []


def test_geen_melding_als_al_opgezegd():
    c = {**OPZEGBAAR, "archivedAt": dag(2026, 6, 1)}
    assert meldingen_voor(c, date(2026, 4, 20)) == []


def test_melding_verlengd_en_afgelopen():
    assert meldingen_voor(dict(OPZEGBAAR), date(2026, 6, 1)) == [("einde:2026-06-01", "wordt vandaag verlengd")]
    stopt = {"renewal": "ends", "endDate": dag(2026, 6, 1)}
    assert meldingen_voor(stopt, date(2026, 6, 1)) == [
        ("opzeg:2026-06-01", "vandaag laatste dag om op te zeggen"),
        ("einde:2026-06-01", "loopt vandaag af"),
    ]
    assert meldingen_voor(stopt, date(2026, 6, 3)) == [("einde:2026-06-01", "is op 1 jun afgelopen")]
    assert meldingen_voor(stopt, date(2026, 6, 5)) == []
