"""Bestanden en labels op één plek (kern/bestanden.py en kern/labels.py), en het overzetten van wat er al was."""
import io

import pytest
from bson import ObjectId
from conftest import ANNA, BRAM, CARLA, A, dag
from test_huishouden import pdf

from kern import backup, samenwonen
from kern.huishouden import EIGENAAR, VELD, als
from modules import MODULES

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 50
HUIS, GELD = {VELD: A}, {VELD: A, EIGENAAR: ANNA}


def start(db) -> None:
    """Wat de app bij het starten doet, voor zover het om deze gegevens gaat."""
    for module in MODULES:
        module.klaarzetten()
    for persoon, huis in ((ANNA, A), (CARLA, A)):
        with als(huis, persoon):
            samenwonen.begin(MODULES)


@pytest.fixture
def oud(app):
    """Een database zoals hij vóór `files` en `labels` was."""
    wordt, db, _ = app

    def bestand(opslag, van, inhoud=PNG, soort="image/png"):
        i = ObjectId()
        db[f"{opslag}.files"].insert_one({"_id": i, "length": len(inhoud), "chunkSize": 261120, "uploadDate": dag(2026, 2, 1),
                                          "filename": "x.png", "metadata": {**van, "contentType": soort}})
        db[f"{opslag}.chunks"].insert_one({"files_id": i, "n": 0, "data": inhoud})
        return i

    def lees(i, **meer):
        return {"fileId": i, "filename": "x", "contentType": "image/png", "size": 1, "uploadedAt": dag(2026, 1, 1), **meer}

    db["rooms"].insert_many([{"name": "Zolder", "order": 0, "icon": "home", **HUIS}, {"name": "Hal", "order": 1, **HUIS}])
    db["categories"].insert_one({"name": "Verwarming", "order": 0, **HUIS})
    db["contract_categories"].insert_one({"name": "Zorg", "order": 0, **GELD})
    boek, foto, plaatje = bestand("handleidingen", HUIS), bestand("bestanden", HUIS), bestand("bestanden", HUIS)
    ketel = db["assets"].insert_one({
        "name": "Ketel", "location": "Zolder", "locations": ["Zolder", "Hal"], "category": "Verwarming", "archivedAt": None, **HUIS,
        "files": [lees(plaatje, kind="typeplate")],
        "manual": lees(boek, pages=9, language="nl", firstPage=2, lastPage=5, scanned=False, suggestions={"tasks": []}),
    }).inserted_id
    log = db["logs"].insert_one({"assetId": ketel, "doneAt": dag(2026, 1, 1), "attachments": [foto], **HUIS}).inserted_id
    polis, loon, stuk = (bestand("documenten", GELD, pdf(), "application/pdf") for _ in range(3))
    contract = db["contracts"].insert_one({
        "name": "Polis", "kind": "insurance", "category": "Zorg", "renewal": "monthly", "archivedAt": None, "document": lees(polis, pages=1),
        "prices": [{"amount": 1, "per": "month", "since": dag(2025, 1, 1)}], **GELD,
    }).inserted_id
    baan = db["jobs"].insert_one({"employer": "Bv", "bonuses": [], **GELD, "terms": [
        {"id": "a", "since": dag(2025, 1, 1), "salary": 1, "per": "month", "document": lees(loon, pages=1)}]}).inserted_id
    post = db["tax_items"].insert_one({"year": 2026, "kind": "other", "title": "Stuk", "status": "received",
                                       "documents": [lees(stuk)], **GELD}).inserted_id
    return wordt, db, {"ketel": ketel, "log": log, "contract": contract, "baan": baan, "post": post, "foto": foto, "stuk": stuk}


def test_overzetten_houdt_alles_bij_elkaar(oud):
    wordt, db, i = oud
    kamers = {r["name"]: r["_id"] for r in db["rooms"].find()}
    for _ in range(2):  # bij elke start: de tweede keer verandert er niets
        start(db)
        client = wordt(ANNA)
        ketel = client.get(f"/assets/{i['ketel']}").json()
        assert (ketel["locations"], ketel["location"], ketel["category"]) == (["Zolder", "Hal"], "Zolder", "Verwarming")
        assert (ketel["manual"]["firstPage"], ketel["manual"]["suggestions"], ketel["files"][0]["kind"]) == (2, {"tasks": []}, "typeplate")
        assert [(r["_id"], r["icon"]) for r in client.get("/rooms").json()] == [(str(kamers["Zolder"]), "home"), (str(kamers["Hal"]), None)]
        assert client.get(f"/assets/{i['ketel']}/logs").json()[0]["attachments"] == [str(i["foto"])]
        assert client.get(f"/bestanden/{i['foto']}").content == PNG
        assert client.get(f"/contracts/{i['contract']}").json()["category"] == "Zorg"
        for pad in (f"/contracts/{i['contract']}/document", f"/jobs/{i['baan']}/terms/a/document",
                    f"/tax/items/{i['post']}/documents/{i['stuk']}", f"/assets/{i['ketel']}/handleiding"):
            assert client.get(pad).status_code == 200, pad
        assert db["files"].count_documents({}) == 6
        assert db["files"].count_documents({EIGENAAR: ANNA}) == 3


def test_wat_je_verwijdert_komt_niet_terug(oud):
    wordt, db, i = oud
    start(db)
    client = wordt(ANNA)
    assert client.delete(f"/contracts/{i['contract']}/document").json()["document"] is None
    assert client.delete(f"/tax/items/{i['post']}/documents/{i['stuk']}").json()["documents"] == []
    hal = next(r for r in client.get("/rooms").json() if r["name"] == "Hal")
    assert client.delete(f"/rooms/{hal['_id']}").status_code == 204
    start(db)
    assert client.get(f"/contracts/{i['contract']}").json()["document"] is None
    assert db["files"].count_documents({}) == 4 and db["documenten.files"].count_documents({}) == 1
    assert [r["name"] for r in client.get("/rooms").json()] == ["Zolder"]


def test_lege_lijst_blijft_leeg(oud):
    wordt, db, i = oud
    start(db)
    client = wordt(ANNA)
    for soort in client.get("/categories").json():
        client.delete(f"/categories/{soort['_id']}")
    start(db)
    assert client.get("/categories").json() == []


@pytest.mark.parametrize("persoon", [None, ANNA])
def test_oude_back_up_terugzetten(oud, persoon):
    """Een back-up van vóór `files` en `labels`: de hele database, of alleen iemands eigen deel."""
    wordt, db, i = oud
    zip_ = b"".join(backup.maak(db, A if persoon else None, persoon))
    start(db)
    client = wordt(ANNA)
    client.delete(f"/contracts/{i['contract']}/document")
    client.post("/rooms", json={"name": "Later toegevoegd"})
    backup.zet_terug(db, io.BytesIO(zip_))
    start(db)
    assert [r["name"] for r in client.get("/rooms").json()] == ["Zolder", "Hal"]
    assert client.get(f"/contracts/{i['contract']}").json()["category"] == "Zorg"
    assert client.get(f"/contracts/{i['contract']}/document").status_code == 200
    assert db["files"].count_documents({}) == 6


def test_apparaat_weg_dan_ook_zijn_bestanden(oud):
    wordt, db, i = oud
    start(db)
    client = wordt(ANNA)
    client.delete(f"/assets/{i['ketel']}")
    assert client.delete(f"/assets/{i['ketel']}/definitief").status_code == 204
    assert db["files"].count_documents({EIGENAAR: None}) == 0
    assert db["bestanden.files"].count_documents({}) == db["handleidingen.files"].count_documents({}) == 0


def test_hernoemen_en_samenvoegen_van_ruimtes(app):
    wordt, _, _ = app
    client = wordt(ANNA)
    lamp = client.post("/assets", json={"name": "Lamp", "locations": ["Hal", "Zolder", "hal"]}).json()
    assert lamp["locations"] == ["Hal", "Zolder"]
    hal, zolder = client.get("/rooms").json()
    client.patch(f"/rooms/{hal['_id']}", json={"name": "Gang"})
    assert client.get("/assets").json()[0]["locations"] == ["Gang", "Zolder"]
    samen = client.patch(f"/rooms/{hal['_id']}", json={"name": "Zolder"}).json()
    assert (samen["_id"], samen["assetCount"]) == (zolder["_id"], 1)
    assert client.get("/assets").json()[0]["locations"] == ["Zolder"]
    assert client.delete(f"/rooms/{zolder['_id']}").status_code == 409


def test_categorieen_van_apparaten_en_contracten_staan_los(app):
    wordt, _, _ = app
    client = wordt(ANNA)
    client.post("/assets", json={"name": "Lamp", "locations": ["Hal"], "category": "Licht"})
    client.post("/contracts", json={"name": "X", "kind": "contract", "category": "Wonen",
                                    "prices": [{"amount": 1, "per": "month", "since": "2025-01-01T00:00:00Z"}]})
    assert [[r["name"] for r in client.get(p).json()] for p in ("/rooms", "/categories", "/contract-categories")] == [["Hal"], ["Licht"], ["Wonen"]]
    assert wordt(CARLA).get("/categories").json() and wordt(CARLA).get("/contract-categories").json() == []
    assert wordt(BRAM).get("/categories").json() == []
