"""Mijn situatie: wat je één keer invult, wat er al in de app staat, en wat eerst bij Toeslagen stond."""
from datetime import date

import pytest
from conftest import ANNA, CARLA, A, dag

from kern.huishouden import EIGENAAR, VELD
from modules.situatie.regels import toeslagpartner

KIND = date(2015, 5, 1)


@pytest.mark.parametrize("relatie, band, kinderen, jaar, uitkomst", [
    (None, None, [], 2027, None), ("single", None, [KIND], 2026, False), ("married", None, [], 2027, True),
    ("cohabiting", True, [], 2027, True), ("cohabiting", False, [], 2026, False), ("cohabiting", None, [], 2027, None),
    # Een minderjarig kind op het adres telt alleen tot en met 2026
    ("cohabiting", False, [KIND], 2026, True), ("cohabiting", False, [KIND], 2027, False),
    ("cohabiting", False, [date(2008, 1, 1)], 2026, False), ("cohabiting", False, [date(2008, 1, 2)], 2026, True),
    ("cohabiting", False, [None], 2026, False),
])
def test_toeslagpartner(relatie, band, kinderen, jaar, uitkomst):
    assert toeslagpartner(relatie, band, kinderen, jaar) is uitkomst


def test_je_wijzigt_alleen_wat_je_meestuurt(app):
    wordt, db, _ = app
    client = wordt(ANNA)
    assert client.get("/situation").json()["relation"] is None
    client.patch("/situation", json={"relation": "cohabiting", "bond": True})
    s = client.patch("/situation", json={"partnerIncome": 3_000_000}).json()
    assert (s["relation"], s["bond"], s["askPartner"], s["partnerIncome"]) == ("cohabiting", True, True, 3_000_000)
    assert client.patch("/situation", json={}).json() == s
    assert wordt(CARLA).get("/situation").json()["relation"] is None  # ook een huisgenoot ziet het niet
    # Geen partner meer: dan bewaren we ook niets over die persoon
    s = wordt(ANNA).patch("/situation", json={"relation": "single"}).json()
    assert (s["askPartner"], s["partnerIncome"]) == (False, None)
    assert db["situations"].count_documents({}) == 1
    assert client.patch("/situation", json={"relation": "iets"}).status_code == 422


def test_woning_uit_de_app(app):
    wordt, _, _ = app
    client = wordt(ANNA)
    client.post("/contracts", json={"kind": "contract", "name": "Huur", "prices": [{"amount": 75_000, "per": "month", "since": "2025-01-01T00:00:00Z"}]})
    s = client.get("/situation").json()
    assert (s["home"], s["rent"], s["homeKnown"], s["rentKnown"]) == ("rent", 75_000, "rent", 75_000)
    assert client.patch("/situation", json={"rent": 70_000}).json()["rent"] == 70_000
    assert client.patch("/situation", json={"rent": None}).json()["rent"] == 75_000
    client.post("/accounts", json={"name": "Huis", "type": "home"})
    assert client.get("/situation").json()["home"] == "own"
    assert client.patch("/situation", json={"home": "rent"}).json()["home"] == "rent"


def test_wat_bij_toeslagen_stond_gaat_mee(app):
    """Het laatst ingevulde jaar. Vulde je hier al iets in, dan verandert er niets."""
    from modules.toeslagen.gegevens import _naar_mijn_situatie

    wordt, db, _ = app
    van = {VELD: A, EIGENAAR: ANNA}
    db["benefits"].insert_many([
        {**van, "year": 2026, "partner": False, "income": 1, "owner": False, "rent": 60_000},
        {**van, "year": 2027, "partner": True, "partnerIncome": 2_000_000, "partnerAssets": 0, "owner": True, "rent": None},
        {VELD: A, EIGENAAR: CARLA, "year": 2027, "received": {"zorgtoeslag": 100}},
    ])
    _naar_mijn_situatie()
    s = wordt(ANNA).get("/situation").json()
    assert (s["relation"], s["bond"], s["partnerIncome"], s["partnerAssets"], s["home"]) == ("cohabiting", True, 2_000_000, 0, "own")
    assert db["situations"].count_documents({}) == 1
    wordt(ANNA).patch("/situation", json={"relation": "married"})
    _naar_mijn_situatie()
    assert wordt(ANNA).get("/situation").json()["relation"] == "married"


def test_huisgenoot_met_kind_in_2026(app):
    """Samenwonend zonder iets vast te leggen: in 2026 toeslagpartner door het kind, in 2027 niet meer."""
    wordt, _, _ = app
    client = wordt(ANNA)
    client.post("/people", json={"name": "Noor", "kind": "child", "birthDate": dag(2020, 5, 1).isoformat()})
    assert client.patch("/situation", json={"relation": "cohabiting", "bond": False}).json()["askPartner"] is True
    partner = lambda jaar: client.get(f"/benefits?year={jaar}").json()["situation"]["partner"]
    assert (partner(2026), partner(2027)) == (True, False)
