"""De widget: een eigen code in plaats van inloggen. Onderhoud lezen, de algemene lijst lezen en er iets bij zetten."""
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
            if pad != "/" and (methode.upper(), pad) not in widget.OPEN_MET_CODE:
                assert client.request(methode, pad, headers=kop).status_code == 401, f"{methode} {pad}"
    for methode, pad in (("post", "/widget/onderhoud"), *((m, p) for m in ("put", "patch", "delete") for p in ("/widget/onderhoud", "/widget/lijstjes"))):
        assert client.request(methode, pad, headers=kop).status_code == 401


def test_nieuwe_code_vervangt_de_oude_en_intrekken_stopt_hem(huis):
    wordt, db, _ = huis
    client = wordt(ANNA)
    assert client.get("/widget-code", headers=APP).json()["createdAt"] is None
    oud, nieuw = maak(client)["code"], maak(client)["code"]
    assert (lees(client, oud).status_code, lees(client, nieuw).status_code) == (401, 200)
    bewaard = db["users"].find_one({"_id": ANNA})["widget"]
    assert nieuw not in str(bewaard) and bewaard["codeHash"] == widget._hash(nieuw)
    status = client.get("/widget-code", headers=APP).json()
    assert status["createdAt"] and set(status) == {"createdAt", "rights"}
    assert wordt(CARLA).get("/widget-code", headers=APP).json()["createdAt"] is None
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


# ---------- De algemene lijst ----------

def test_algemene_lijst_lezen_en_toevoegen(huis):
    wordt, db, _ = huis
    client = wordt(ANNA)
    kop = {"Authorization": f"Bearer {maak(client)['code']}"}
    assert client.get("/widget/lijstjes", headers=kop).json() == {"name": "Algemeen", "sort": "newest", "items": []}
    for titel in ("Melk", "  Lamp  "):
        assert client.post("/widget/lijstjes", json={"title": titel}, headers=kop).json() == {"title": titel.strip(), "due": None}
    lijst = client.get("/lists", headers=APP).json()[0]
    assert lijst["main"] and [t["title"] for t in lijst["items"]] == ["Melk", "Lamp"]
    pad = f"/lists/{lijst['_id']}/items"
    client.patch(f"{pad}/{lijst['items'][0]['id']}", json={"done": True}, headers=APP)
    client.post(pad, json={"title": "Bank", "notes": "GEHEIM", "dueDate": "2027-01-02T00:00:00Z", "steps": [{"title": "GEHEIM"}]}, headers=APP)
    ander = client.post("/lists", json={"name": "GEHEIM"}, headers=APP).json()["_id"]
    client.post(f"/lists/{ander}/items", json={"title": "GEHEIM"}, headers=APP)
    antwoord = client.get("/widget/lijstjes", headers=kop)
    assert antwoord.json()["items"] == [{"title": "Lamp", "due": None}, {"title": "Bank", "due": "2027-01-02"}]
    assert "GEHEIM" not in antwoord.text


def test_toevoegen_komt_alleen_op_je_eigen_lijst(huis):
    """Carla woont bij Anna, maar haar widget raakt alleen haar eigen algemene lijst."""
    wordt, _, _ = huis
    codes = {wie: maak(wordt(wie))["code"] for wie in (ANNA, CARLA)}
    wordt(BRAM).post("/widget/lijstjes", json={"title": "Van Carla"}, headers={"Authorization": f"Bearer {codes[CARLA]}"})
    aantal = {wie: len(wordt(BRAM).get("/widget/lijstjes", headers={"Authorization": f"Bearer {c}"}).json()["items"]) for wie, c in codes.items()}
    assert aantal == {ANNA: 0, CARLA: 1}


def test_toevoegen_controleert_de_invoer_en_heeft_een_grens(huis, monkeypatch):
    from modules.lijstjes import widget as lijst

    wordt, _, _ = huis
    client = wordt(ANNA)
    kop = {"Authorization": f"Bearer {maak(client)['code']}"}
    for fout in ({}, {"title": " "}, {"title": "x" * 201}, {"title": "x", "done": True}):
        assert client.post("/widget/lijstjes", json=fout, headers=kop).status_code == 422
    monkeypatch.setattr(lijst, "MAX_TAKEN", 2)
    codes = [client.post("/widget/lijstjes", json={"title": "x"}, headers=kop).status_code for _ in range(3)]
    assert codes == [201, 201, 409]


def test_code_van_voor_de_lijstjes_blijft_alleen_voor_onderhoud(huis):
    wordt, db, _ = huis
    client = wordt(ANNA)
    code = maak(client)["code"]
    db["users"].update_one({"_id": ANNA}, {"$unset": {"widget.rights": ""}})
    kop = {"Authorization": f"Bearer {code}"}
    assert lees(client, code).status_code == 200
    assert client.get("/widget/lijstjes", headers=kop).status_code == 401
    assert client.post("/widget/lijstjes", json={"title": "x"}, headers=kop).status_code == 401
    assert client.get("/widget-code", headers=APP).json()["rights"] == ["onderhoud"]
    maak(client)
    assert client.get("/widget-code", headers=APP).json()["rights"] == ["onderhoud", "lijstjes"]
