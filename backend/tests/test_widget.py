"""De widget: een eigen code in plaats van inloggen, en alleen het onderhoud lezen."""
import main
import pytest
from conftest import ANNA, BRAM, CARLA, VELD, B, dag

from kern import widget

SLEUTEL = "sleutel-van-de-app"
APP = {"X-App-Sleutel": SLEUTEL}


@pytest.fixture
def huis(app, monkeypatch):
    """Zoals live: de backend wil de sleutel zien, behalve van een widget."""
    monkeypatch.setattr(main, "APP_SLEUTEL", SLEUTEL)
    wordt, db, main_app = app
    client = wordt(ANNA)
    ketel = client.post("/assets", json={"name": "Ketel", "locations": ["Zolder"]}, headers=APP).json()["_id"]
    for titel, wanneer in (("Beurt", "2027-03-01T00:00:00Z"), ("Bijvullen", "2026-01-01T00:00:00Z")):
        client.post("/tasks", json={"assetId": ketel, "title": titel, "every": 1, "unit": "years", "nextDue": wanneer}, headers=APP)
    return wordt, db, main_app


def maak(client) -> dict:
    antwoord = client.post("/widget-code", headers=APP)
    assert antwoord.status_code == 201
    return antwoord.json()


def lees(client, code: str):
    return client.get("/widget/onderhoud", headers={"Authorization": f"Bearer {code}"})


def test_widget_ziet_het_onderhoud_zonder_sleutel_van_de_app(huis):
    wordt, _, _ = huis
    nieuw = maak(wordt(ANNA))
    assert nieuw["address"] == "https://testserver/widget/onderhoud"
    assert lees(wordt(BRAM), nieuw["code"]).json() == [  # wie er is ingelogd doet er niet toe, alleen de code
        {"title": "Bijvullen", "asset": "Ketel", "due": "2026-01-01"},
        {"title": "Beurt", "asset": "Ketel", "due": "2027-03-01"},
    ]


def test_zonder_goede_code_niets(huis):
    wordt, _, _ = huis
    client = wordt(ANNA)
    maak(client)
    for kop in ({}, APP, {"Authorization": ""}, {"Authorization": "Bearer "}, {"Authorization": "Bearer fout"}):
        antwoord = client.get("/widget/onderhoud", headers=kop)
        assert antwoord.status_code == 401 and "Ketel" not in antwoord.text


def test_code_opent_verder_niets(huis):
    """Met de code en zonder de sleutel is elk ander adres dicht, ook wijzigen op het adres van de widget zelf."""
    wordt, _, main_app = huis
    client = wordt(ANNA)
    kop = {"Authorization": f"Bearer {maak(client)['code']}"}
    for pad, methodes in main_app.openapi()["paths"].items():
        for methode in methodes:
            if pad != "/" and (pad, methode) != ("/widget/onderhoud", "get"):
                assert client.request(methode, pad, headers=kop).status_code == 401, f"{methode} {pad}"
    for methode in ("post", "put", "patch", "delete"):
        assert client.request(methode, "/widget/onderhoud", headers=kop).status_code == 401


def test_nieuwe_code_vervangt_de_oude_en_intrekken_stopt_hem(huis):
    wordt, db, _ = huis
    client = wordt(ANNA)
    assert client.get("/widget-code", headers=APP).json() == {"createdAt": None}
    oud, nieuw = maak(client)["code"], maak(client)["code"]
    assert (lees(client, oud).status_code, lees(client, nieuw).status_code) == (401, 200)
    bewaard = db["users"].find_one({"_id": ANNA})["widget"]
    assert nieuw not in str(bewaard) and bewaard["codeHash"] == widget._hash(nieuw)
    status = client.get("/widget-code", headers=APP).json()
    assert status["createdAt"] and set(status) == {"createdAt"}
    assert wordt(CARLA).get("/widget-code", headers=APP).json() == {"createdAt": None}
    assert client.get("/household", headers=APP).text.count("codeHash") == 0
    wordt(CARLA).delete("/widget-code", headers=APP)
    assert lees(client, nieuw).status_code == 200, "een ander trekt jouw widget niet in"
    wordt(ANNA).delete("/widget-code", headers=APP)
    assert lees(client, nieuw).status_code == 401


def test_widget_gaat_mee_naar_een_ander_huishouden_en_toont_geen_archief(huis):
    wordt, db, _ = huis
    client = wordt(ANNA)
    code = maak(client)["code"]
    db["assets"].update_many({}, {"$set": {"archivedAt": dag(2026, 1, 1)}})
    assert lees(client, code).json() == []
    db["assets"].update_many({}, {"$set": {"archivedAt": None}})
    db["users"].update_one({"_id": ANNA}, {"$set": {VELD: B}})
    assert lees(client, code).json() == []
