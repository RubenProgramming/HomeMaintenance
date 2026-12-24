"""Toeslagen: de rekenregels met de voorbeelden bij de bronnen, en de pagina met gegevens uit de andere modules."""
from dataclasses import replace
from datetime import date

import pytest
from bson import ObjectId
from conftest import ANNA, BRAM, CARLA, A, B, dag

from kern.huishouden import EIGENAAR, VELD
from modules.lasten.huur import WONING
from modules.toeslagen.bedragen import JAARREGELS
from modules.toeslagen.regels import Situatie, bereken, inkomensgrens, opvang, vanaf

W = {(r.onderwerp, r.jaar): r.waarden for r in JAARREGELS}
ALLEEN = Situatie(jaar=2027, geboren=date(1990, 6, 1), partner=False, inkomen=0, vermogen=0, koop=False)
SAMEN = replace(ALLEEN, partner=True, inkomen_partner=0, vermogen_partner=0)


def reken(soort, s: Situatie):
    return bereken(soort, s, W[soort, s.jaar])


def maand(soort, s: Situatie) -> int:
    uit = reken(soort, s)
    return uit.maanden[0] // 100 if uit.maanden else 0


# ---------- Rekenregels ----------

@pytest.mark.parametrize("jaar, s, inkomen, bedrag", [
    (2027, ALLEEN, 0, 140), (2027, ALLEEN, 35_000, 93), (2027, ALLEEN, 40_000, 36), (2027, ALLEEN, 43_000, 2), (2027, ALLEEN, 43_100, 0),
    (2027, SAMEN, 0, 270), (2027, SAMEN, 54_200, 3), (2027, SAMEN, 54_400, 0),
    (2026, ALLEEN, 0, 129), (2026, SAMEN, 0, 246), (2026, ALLEEN, 40_900, 0), (2026, SAMEN, 51_200, 0),
])
def test_zorgtoeslag(jaar, s, inkomen, bedrag):
    assert maand("zorgtoeslag", replace(s, jaar=jaar, inkomen=inkomen * 100)) == bedrag


def test_huurtoeslag():
    huurder = replace(ALLEEN, huur=75_000)
    assert maand("huurtoeslag", replace(huurder, inkomen=2_800_000)) == 366
    assert maand("huurtoeslag", replace(huurder, inkomen=3_600_000, andere_volwassenen=1)) == 390
    assert reken("huurtoeslag", replace(huurder, koop=True)).reden == "owner"
    assert reken("huurtoeslag", replace(huurder, huur=15_000)).reden == "rent"
    # Boven de maximale huur telt het meerdere niet mee, en onder de 21 alleen tot de kwaliteitskortingsgrens
    assert maand("huurtoeslag", replace(huurder, huur=200_000)) == maand("huurtoeslag", replace(huurder, huur=95_971))
    jong = replace(huurder, geboren=date(2007, 6, 15))
    assert reken("huurtoeslag", jong).maanden == (30_400,) * 12
    assert reken("huurtoeslag", replace(huurder, geboren=date(1955, 1, 1))).status == "check"


def test_kindgebonden_budget_per_maand():
    kind = replace(SAMEN, kinderen=(date(2020, 5, 1),))
    assert maand("kindgebonden_budget", kind) == 226                      # 2.716 / 12
    assert maand("kindgebonden_budget", replace(kind, inkomen=5_000_000)) == 163   # min 8,05% van 9.440
    assert maand("kindgebonden_budget", replace(kind, partner=False)) == 518        # + 3.505 alleenstaand
    # In april 12 geworden: vanaf mei meer. Op 10 maart 18: tot en met maart.
    groter = reken("kindgebonden_budget", replace(SAMEN, kinderen=(date(2015, 4, 20),))).maanden
    assert (groter[3], groter[4]) == (22_600, 28_800)
    klaar = reken("kindgebonden_budget", replace(SAMEN, kinderen=(date(2009, 3, 10),))).maanden
    assert [bool(m) for m in klaar] == [True] * 3 + [False] * 9
    # Nog niet geboren op de eerste van de maand: pas vanaf de maand erna
    baby = reken("kindgebonden_budget", replace(SAMEN, kinderen=(date(2027, 9, 12),))).maanden
    assert vanaf(baby, date(2026, 12, 23), 2027) == 10
    assert reken("kindgebonden_budget", SAMEN).reden == "children"


def test_te_veel_vermogen():
    assert maand("zorgtoeslag", replace(ALLEEN, vermogen=11_912_200)) == 140
    assert reken("zorgtoeslag", replace(ALLEEN, vermogen=11_912_300)).reden == "assets"
    assert reken("huurtoeslag", replace(ALLEEN, vermogen=4_000_000, huur=75_000)).reden == "assets"


def test_alleen_vragen_wat_nodig_is():
    """Is het antwoord toch al nee, dan hoef je de rest niet op te zoeken."""
    leeg = Situatie(jaar=2027)
    assert reken("zorgtoeslag", leeg).mist == ("birthDate", "partner", "income", "assets")
    assert reken("zorgtoeslag", replace(leeg, inkomen=6_000_000)).reden == "income"
    assert reken("zorgtoeslag", replace(leeg, inkomen=5_000_000)).status == "missing"      # met partner kan het nog
    assert reken("zorgtoeslag", replace(leeg, vermogen=20_000_000)).reden == "assets"
    assert reken("huurtoeslag", replace(leeg, koop=True)).reden == "owner"
    assert reken("huurtoeslag", replace(leeg, koop=False)).mist[:2] == ("birthDate", "rent")
    assert reken("kindgebonden_budget", leeg).reden == "children"
    assert reken("kindgebonden_budget", replace(leeg, kinderen=(None,))).mist[0] == "childBirthDate"


def test_opvang_rekenen_we_niet_uit():
    assert opvang(replace(ALLEEN, kinderen=(date(2025, 1, 1),))).status == "check"
    assert opvang(replace(ALLEEN, kinderen=(date(2012, 1, 1),))).status == "no"


def test_inkomensgrens_klopt_met_de_bron():
    for jaar, s, grens in ((2026, ALLEEN, 40_857), (2026, SAMEN, 51_142), (2027, ALLEEN, 43_017), (2027, SAMEN, 54_290)):
        assert abs(inkomensgrens("zorgtoeslag", replace(s, jaar=jaar), W["zorgtoeslag", jaar]) / 100 - grens) <= 100
    onbekend = replace(ALLEEN, partner=None)
    assert inkomensgrens("zorgtoeslag", onbekend, W["zorgtoeslag", 2027]) == inkomensgrens("zorgtoeslag", SAMEN, W["zorgtoeslag", 2027])


def test_huur_van_de_woning_herkennen():
    assert all(WONING.match(n) for n in ("Huur", "huur woning", "Huur van het huis", "Kale huur"))
    assert not any(WONING.match(n) for n in ("Huurauto", "Huur garage", "Huurdersvereniging", "Verhuur"))


# ---------- De pagina ----------

def soorten(antwoord) -> dict:
    assert antwoord.status_code == 200, antwoord.text
    return {t["kind"]: t for t in antwoord.json()["benefits"]}


def ik(client, persoon, geboren="1990-06-01T00:00:00Z") -> None:
    assert client.put(f"/people/{persoon}", json={"name": "x", "kind": "adult", "birthDate": geboren}).status_code == 200


def zet(client, **situatie) -> dict:
    antwoord = client.patch("/situation", json=situatie)
    assert antwoord.status_code == 200, antwoord.text
    return antwoord.json()


def test_gegevens_komen_uit_de_andere_modules(app):
    wordt, _, _ = app
    client = wordt(ANNA)
    client.post("/jobs", json={"employer": "Werk", "term": {"since": "2025-01-01T00:00:00Z", "salary": 250_000, "holidayPct": 0}})
    client.post("/accounts", json={"name": "Sparen", "type": "savings", "balances": [{"date": "2026-01-01T00:00:00Z", "amount": 500_000}]})
    client.post("/contracts", json={"kind": "contract", "name": "Huur", "prices": [{"amount": 75_000, "per": "month", "since": "2025-01-01T00:00:00Z"}]})
    situatie = client.get("/benefits?year=2026").json()["situation"]
    assert (situatie["income"]["value"], situatie["assets"]["value"], situatie["rent"]["value"], situatie["owner"]["value"]) == (3_000_000, 500_000, 75_000, False)
    assert soorten(client.get("/benefits?year=2026"))["zorgtoeslag"]["missing"] == ["birthDate", "partner"]
    ik(client, ANNA)
    zet(client, relation="single")
    uit = client.get("/benefits?year=2026")
    zorg = soorten(uit)["zorgtoeslag"]
    assert (zorg["outcome"], zorg["monthly"], zorg["checkedAt"][:10]) == ("yes", 12_600, "2026-12-23")
    assert uit.json()["monthly"] == zorg["monthly"] + soorten(uit)["huurtoeslag"]["monthly"]
    # Hier vul je niets in: dat kan alleen op de plek zelf
    assert client.put("/benefits/2026", json={"income": 1}).status_code in (404, 405)


def test_vermogen_zonder_stand_op_1_januari(app):
    """Eén rekening zonder die stand maakt het vermogen niet leeg."""
    wordt, _, _ = app
    client = wordt(ANNA)

    def rekening(naam, soort, *standen):
        antwoord = client.post("/accounts", json={"name": naam, "type": soort, "balances": [{"date": f"{d}T00:00:00Z", "amount": b} for d, b in standen]})
        assert antwoord.status_code == 201, antwoord.text

    vermogen = lambda: client.get("/benefits?year=2026").json()["situation"]["assets"]
    rekening("Leeg", "payment")
    assert vermogen()["value"] is None
    rekening("Sparen", "savings", ("2026-01-01", 500_000))
    rekening("Beleggen", "investment", ("2026-05-01", 200_000), ("2026-06-01", 900_000))
    rekening("Lening", "debt", ("2026-03-01", 100_000))
    assert vermogen()["value"] == 600_000
    assert "Van Beleggen en Lening is die stand niet bekend" in vermogen()["note"]
    assert "Van Leeg is geen stand bekend" in vermogen()["note"]


def werk(client, salaris) -> str:
    return client.post("/jobs", json={"employer": "Werk", "term": {"since": "2025-01-01T00:00:00Z", "salary": salaris, "holidayPct": 0}}).json()["_id"]


def test_wat_je_ermee_deed(app):
    wordt, db, _ = app
    client = wordt(ANNA)
    ik(client, ANNA)
    zet(client, relation="single", home="own")
    client.post("/accounts", json={"name": "Betalen", "type": "payment", "balances": [{"date": "2026-01-01T00:00:00Z", "amount": 0}]})
    baan = werk(client, 300_000)
    klaar = client.put("/benefits/2027/zorgtoeslag", json={"status": "done"})
    toen = klaar.json()["monthly"]
    assert (toen > 0, klaar.json()["openMonthly"], soorten(klaar)["zorgtoeslag"]["change"]) == (True, 0, None)
    advies = db["insights"].find_one({})
    assert (advies["outcome"]["monthly"], advies["inputs"]["income"], advies["ruleIds"]) == (
        toen, 3_600_000, [db["rules"].find_one({"topic": "zorgtoeslag", "validFrom": dag(2027, 1, 1)})["_id"]])
    assert client.delete(f"/jobs/{baan}").status_code == 204
    werk(client, 340_000)
    anders = soorten(client.get("/benefits?year=2027"))["zorgtoeslag"]
    assert anders["monthly"] < toen and f"€ {toen // 100}" in anders["change"]
    te_veel = soorten(client.put("/benefits/2027/zorgtoeslag", json={"status": "done", "received": toen}))["zorgtoeslag"]
    assert "terugbetalen" in te_veel["change"]
    weg = client.put("/benefits/2027/zorgtoeslag", json={"status": "dismissed"})
    assert weg.json()["monthly"] == 0 and soorten(weg)["zorgtoeslag"]["received"] is None
    client.put("/benefits/2027/zorgtoeslag", json={"status": None})
    assert db["insights"].count_documents({}) == 0


def test_onbekend_jaar_of_soort(app):
    wordt, _, _ = app
    client = wordt(ANNA)
    assert client.put("/benefits/2020/zorgtoeslag", json={}).status_code == 404
    assert client.put("/benefits/2027/iets", json={}).status_code == 404


# ---------- Wie er in huis zijn ----------

def test_personen(app):
    wordt, db, _ = app
    client = wordt(ANNA)
    ik(client, ANNA)
    ik(client, ANNA, "1991-01-01T00:00:00Z")
    assert db["people"].count_documents({"userId": ANNA}) == 1
    client.post("/people", json={"name": "Noor", "kind": "child", "birthDate": "2020-05-01T00:00:00Z"})
    lijst = wordt(CARLA).get("/people").json()  # van het huis: een huisgenoot ziet hetzelfde
    assert [(p["name"], p["me"], p["member"]) for p in lijst] == [("Anna", False, True), ("Carla", True, True), ("Noor", False, False)]
    assert lijst[0]["birthDate"].startswith("1991")
    assert [p["name"] for p in wordt(BRAM).get("/people").json()] == ["Bram"]
    assert client.post("/people", json={"name": "x", "kind": "child", "birthDate": "2090-01-01T00:00:00Z"}).status_code == 422
    assert wordt(ANNA).delete(f"/people/{ANNA}").status_code == 404
    assert wordt(ANNA).delete(f"/people/{lijst[2]['_id']}").status_code == 204


def test_verhuizen(app):
    """Uit huis: je eigen geboortedatum gaat mee, de kinderen blijven staan. Woonde je alleen, dan komt iedereen mee."""
    from kern import personen

    _, db, _ = app
    oud = ObjectId()
    db["people"].insert_many([{VELD: A, "userId": ANNA, "kind": "adult"}, {VELD: A, "name": "Noor", "kind": "child"}, {VELD: B, "name": "Tom", "kind": "child"}])
    personen.neem_mee(ANNA, A, oud, iedereen=False)
    personen.neem_mee(BRAM, B, A, iedereen=True)
    assert [d["userId"] for d in db["people"].find({VELD: oud})] == [ANNA]
    assert sorted(d["name"] for d in db["people"].find({VELD: A})) == ["Noor", "Tom"]


def test_toeslagen_zijn_van_jezelf(app):
    wordt, db, _ = app
    wordt(ANNA).put("/benefits/2027/zorgtoeslag", json={"status": "done", "received": 777})
    assert db["benefits"].find_one({})[EIGENAAR] == ANNA
    assert soorten(wordt(CARLA).get("/benefits?year=2027"))["zorgtoeslag"]["received"] is None
