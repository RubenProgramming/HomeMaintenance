"""Eén source per post bij Aangifte, meldingen die maar één keer komen, en het overzetten van wat er al was."""
from datetime import date

import mongomock
import pytest
from bson import ObjectId
from conftest import ANNA, CARLA, A, met_document
from test_bestanden_en_labels import start

from kern import meldingen
from kern.huishouden import EIGENAAR, VELD, als
from modules.aangifte import melding as aangiftemelding
from modules.aangifte.bronnen import bron_weg
from modules.lasten import melding as lastenmelding

GELD = {VELD: A, EIGENAAR: ANNA}
SINDS = "2025-01-01T00:00:00Z"


@pytest.fixture(autouse=True)
def indexen_een_keer(monkeypatch):
    """mongomock let bij het maken van een index op bestaande gegevens niet op partialFilterExpression. Daarom maken
    we ze op een lege database (eerst start), en slaan we ze daarna over, zoals MongoDB zelf ook doet."""
    echt, gemaakt = mongomock.Collection.create_index, set()

    def een_keer(col, velden, **opties):
        sleutel = (id(col.database), col.name, str(velden))
        if sleutel not in gemaakt:
            gemaakt.add(sleutel)
            return echt(col, velden, **opties)
        return "bestond al"

    monkeypatch.setattr(mongomock.Collection, "create_index", een_keer)


def oude_post(db, titel, jaar=2025, **velden):
    return db["tax_items"].insert_one({
        "year": jaar, "kind": "other", "title": titel, "status": "expected", "amount": None, "documents": [], **velden, **GELD,
    }).inserted_id


def test_vier_velden_worden_een_source(app):
    wordt, db, _ = app
    start(db)
    contract, baan, zaak, rekening = (ObjectId() for _ in range(4))
    velden = {"contractId": contract, "jobId": baan, "businessId": zaak, "accountId": rekening}
    for veld, i in velden.items():
        oude_post(db, veld, **{veld: i})
    vorig = oude_post(db, "Los", recurring=True)
    oude_post(db, "Los nu", 2026, sourceId=vorig)
    for _ in range(2):
        start(db)
        per_titel = {p["title"]: p for p in db["tax_items"].find()}
        assert [per_titel[v]["source"] for v in velden] == [
            {"type": s, "id": velden[v]} for s, v in (("contract", "contractId"), ("job", "jobId"), ("business", "businessId"), ("account", "accountId"))]
        assert per_titel["Los"]["source"] is None and per_titel["Los nu"]["previousId"] == vorig
    los = next(p for p in wordt(ANNA).get("/tax/items?year=2026").json() if p["title"] == "Los nu")
    assert (los["sourceId"], los["contractId"]) == (str(vorig), None)


def test_dubbele_post_door_een_update(app):
    """De vorige versie zette hem ook nog klaar, terwijl de nieuwe al draaide."""
    wordt, db, _ = app
    contract = ObjectId()
    start(db)
    goed = db["tax_items"].insert_one({"year": 2025, "title": "Goed", "source": {"type": "contract", "id": contract}, **GELD}).inserted_id
    oude_post(db, "Dubbel", contractId=contract)
    eigen = oude_post(db, "Met document", contractId=contract)
    met_document(db, eigen)
    start(db)
    over = {p["_id"]: p["source"] for p in db["tax_items"].find()}
    assert over == {goed: {"type": "contract", "id": contract}, eigen: None}


@pytest.mark.parametrize("velden, blijft", [
    ({}, False), ({"amount": 5}, True), ({"notes": "x"}, True),
    ({"income": "business", "amount": 5, "business": {"received": []}}, False),
    ({"income": "business", "business": {"received": ["results"]}}, True),
    ({"income": "business", "amountOverride": True}, True),
])
def test_bron_weg_bewaart_wat_van_jou_is(app, velden, blijft):
    _, db, _ = app
    i = ObjectId()
    with als(A, ANNA):
        db["tax_items"].insert_one({"year": 2025, "title": "x", "source": {"type": "job", "id": i}, **velden, **GELD})
        bron_weg("job", i)
    assert [p["source"] for p in db["tax_items"].find()] == ([None] if blijft else [])


def test_post_weggooien_werkt_door_in_de_bron(app):
    wordt, db, _ = app
    client = wordt(ANNA)
    prijs = [{"amount": 100, "per": "month", "since": SINDS}]
    contract = client.post("/contracts", json={"kind": "insurance", "name": "Zorg", "prices": prijs, "taxKind": "care"}).json()["_id"]
    client.post("/jobs", json={"employer": "Bv", "term": {"since": SINDS, "salary": 1000}})
    posten = client.get("/tax/items?year=2026").json()
    assert len(posten) == 2
    for post in posten:
        client.delete(f"/tax/items/{post['_id']}")
    assert client.get("/tax/items?year=2026").json() == []
    assert client.get(f"/contracts/{contract}").json()["taxKind"] is None
    assert [p["kind"] for p in client.get("/tax/items?year=2025").json()] == ["income"], "alleen dat jaar niet"


def test_melding_komt_een_keer_en_voor_ieder_apart(app, monkeypatch):
    wordt, db, _ = app
    start(db)
    verstuurd = []
    monkeypatch.setattr(meldingen, "webpush", lambda subscription_info, data, **_: verstuurd.append(data))
    for module in (meldingen, lastenmelding, aangiftemelding):
        monkeypatch.setattr(module, "vandaag", lambda: date(2027, 2, 2), raising=False)
    for wie, naam in ((ANNA, "Gas"), (CARLA, "Krant")):
        client = wordt(wie)
        client.post("/push/abonnementen", json={"endpoint": f"https://push.example/{naam}", "keys": {"a": "b"}})
        client.post("/contracts", json={"kind": "contract", "name": naam, "renewal": "ends", "endDate": "2027-02-02T00:00:00Z",
                                        "prices": [{"amount": 1, "per": "month", "since": SINDS}]})
    client.post("/push/dagelijks?forceer=true")
    assert sorted(("Gas" in t, "Krant" in t) for t in verstuurd) == [(False, True), (True, False)]
    client.post("/push/dagelijks?forceer=true")
    assert len(verstuurd) == 2
    assert db["notifications"].count_documents({EIGENAAR: ANNA}) == 2  # opzeggen en aflopen
    gas = wordt(ANNA).get("/contracts").json()[0]["_id"]
    wordt(ANNA).delete(f"/contracts/{gas}")
    wordt(ANNA).delete(f"/contracts/{gas}/definitief")
    assert db["notifications"].count_documents({EIGENAAR: ANNA}) == 0


def test_al_verstuurde_meldingen_gaan_mee(app):
    _, db, _ = app
    contract = db["contracts"].insert_one({"name": "Gas", "kind": "contract", "notified": ["opzeg:2026-05-01"], **GELD}).inserted_id
    db["instellingen"].insert_one({"_id": f"belasting:{ANNA}", "notified": ["2025:februari"]})
    for _ in range(2):
        start(db)
        assert sorted(n["key"] for n in db["notifications"].find()) == ["aangifte:2025:februari", f"contract:{contract}:opzeg:2026-05-01"]
