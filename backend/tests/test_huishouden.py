"""Het ene huishouden ziet en verandert nooit iets van het andere. En binnen een huishouden is alles over geld
privé, tot je het deelt.

Eerst de bewaker zelf (kern/huishouden.py), dan de hele app: huishouden A zet overal iets neer, en
huishouden B (en de huisgenoot van A, voor het geld) probeert er via elk adres bij te komen. Een nieuw adres
doet vanzelf mee. Samen delen, uitnodigen en uit elkaar gaan staat in test_samen.py.
"""
import io
import re
from pathlib import Path

import mongomock
import pypdfium2
import pytest
from bson import ObjectId
from conftest import ANNA, BRAM, CARLA, A, B, opslag_in
from gridfs.errors import NoFile

from kern import huishouden
from kern.huishouden import EIGENAAR, VELD, EigenVerzameling, GeenHuishouden, als


@pytest.fixture
def col():
    return EigenVerzameling(mongomock.MongoClient(tz_aware=True)["onderhoud"]["dingen"])


# ---------- De bewaker ----------

def test_zonder_huishouden_gebeurt_er_niets(col):
    for vraag in (lambda: col.find(), lambda: col.find_one({}), lambda: col.insert_one({"x": 1}),
                  lambda: col.update_many({}, {"$set": {"x": 1}}), lambda: col.delete_many({}),
                  lambda: col.count_documents({}), lambda: col.distinct("x")):
        with pytest.raises(GeenHuishouden):
            vraag()


def test_elk_huishouden_zijn_eigen_gegevens(col):
    with als(A, ANNA):
        van_a = col.insert_one({"naam": "a"}).inserted_id
    with als(B, BRAM):
        col.insert_many([{"naam": "b"}, {"naam": "b2"}])
        assert [d["naam"] for d in col.find().sort("naam", 1)] == ["b", "b2"]
        assert col.find_one({"_id": van_a}) is None
        assert col.count_documents({}) == 2
        assert sorted(col.distinct("naam")) == ["b", "b2"]
        assert col.update_one({"_id": van_a}, {"$set": {"naam": "gekaapt"}}).matched_count == 0
        assert col.update_many({}, {"$set": {"gezien": True}}).matched_count == 2
        assert col.delete_one({"_id": van_a}).deleted_count == 0
        assert col.delete_many({}).deleted_count == 2
    with als(A, ANNA):
        assert col.find_one({}) == {"_id": van_a, "naam": "a"}  # onaangeroerd, en zonder het huishouden erbij


def test_upsert_krijgt_het_huishouden(col):
    with als(A, ANNA):
        col.update_one({"sleutel": 1}, {"$set": {"x": 1}}, upsert=True)
    assert col.ruw.find_one({"sleutel": 1})[VELD] == A


def test_persoonlijk_ziet_ook_je_huisgenoot_niet():
    col = EigenVerzameling(mongomock.MongoClient(tz_aware=True)["onderhoud"]["geld"], persoonlijk=True)
    with als(A, ANNA):
        van_anna = col.insert_one({"naam": "a"}).inserted_id
    with als(A, CARLA):
        assert col.find_one({"_id": van_anna}) is None and col.count_documents({}) == 0
        assert col.delete_many({}).deleted_count == 0
        with pytest.raises(ValueError):
            col.find({EIGENAAR: ANNA})


def test_huishouden_kies_je_niet_zelf(col):
    with als(B, BRAM), pytest.raises(ValueError):
        col.find({VELD: A})


def test_alleen_wat_bewaakt_is_kan(col):
    with als(A, ANNA), pytest.raises(AttributeError):
        col.aggregate([])


def test_bestanden_van_een_ander():
    opslag = opslag_in(mongomock.MongoClient(tz_aware=True)["onderhoud"], "documenten")
    with als(A, ANNA):
        bestand = opslag.upload_from_stream("a.pdf", b"geheim", metadata={"contentType": "application/pdf"})
        assert opslag.open_download_stream(bestand).read() == b"geheim"
    with als(B, BRAM):
        with pytest.raises(NoFile):
            opslag.open_download_stream(bestand)
        with pytest.raises(NoFile):
            opslag.delete(bestand)
        assert list(opslag.find()) == []


def test_modules_gebruiken_alleen_bewaakte_verzamelingen():
    """.ruw is van iedereen: alleen voor indexen en omzettingen. En nergens rechtstreeks db["..."]."""
    backend = Path(__file__).parent.parent
    for bestand in (backend / "modules").rglob("*.py"):
        tekst = bestand.read_text()
        if bestand.name == "gegevens.py":
            assert not re.search(r"^\w+ = db\[", tekst, re.M), f"{bestand}: gebruik EigenVerzameling"
        else:
            assert ".ruw" not in tekst and not re.search(r"\bdb\[|import .*\bdb\b", tekst), bestand


# ---------- De hele app ----------

def pdf() -> bytes:
    document = pypdfium2.PdfDocument.new()
    document.new_page(200, 200)
    uit = io.BytesIO()
    document.save(uit)
    return uit.getvalue()


def vul(client) -> None:
    """In elke module iets, met overal het woord GEHEIM in."""
    PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 50

    def post(pad, **wat):
        antwoord = client.post(pad, **wat)
        assert antwoord.status_code in (200, 201), f"{pad}: {antwoord.text}"
        return antwoord.json()

    sinds = "2025-01-01T00:00:00Z"
    apparaat = post("/assets", json={"name": "GEHEIM ketel", "locations": ["GEHEIM zolder"], "category": "GEHEIM soort"})["_id"]
    post(f"/assets/{apparaat}/bestanden", files={"bestand": ("GEHEIM.png", PNG)}, data={"soort": "photo"})
    post(f"/assets/{apparaat}/handleiding", files={"bestand": ("GEHEIM.pdf", pdf())})
    taak = post("/tasks", json={"assetId": apparaat, "title": "GEHEIM beurt", "every": 1, "unit": "years", "nextDue": sinds})["_id"]
    log = post(f"/assets/{apparaat}/logs", json={"title": "GEHEIM pomp", "performedBy": "GEHEIM monteur"})["_id"]
    post(f"/logs/{log}/fotos", files={"bestand": ("GEHEIM.png", PNG)})
    post(f"/tasks/{taak}/done", json={"performedBy": "GEHEIM monteur"})
    rekening = post("/accounts", json={"name": "GEHEIM rekening", "type": "savings", "balances": [{"date": "2026-01-01T00:00:00Z", "amount": 777}]})["_id"]
    contract = post("/contracts", json={"kind": "insurance", "name": "GEHEIM polis", "category": "GEHEIM cat", "accountId": rekening,
                                        "prices": [{"amount": 777, "per": "month", "since": sinds}], "taxKind": "care"})["_id"]
    post(f"/contracts/{contract}/document", files={"bestand": ("GEHEIM.pdf", pdf())})
    baan = post("/jobs", json={"employer": "GEHEIM bv", "term": {"since": sinds, "salary": 777}})
    post(f"/jobs/{baan['_id']}/terms/{baan['terms'][0]['id']}/document", files={"bestand": ("GEHEIM.pdf", pdf())})
    zaak = post("/businesses", json={"name": "GEHEIM zaak"})["_id"]
    post(f"/businesses/{zaak}/entries", json={"kind": "revenue", "date": "2026-04-01T00:00:00Z", "amount": 777})
    stuk = post("/tax/items", json={"year": 2026, "kind": "other", "title": "GEHEIM stuk"})["_id"]
    post(f"/tax/items/{stuk}/documents", files={"bestand": ("GEHEIM.pdf", pdf())})
    post("/push/abonnementen", json={"endpoint": "https://push.example/GEHEIM", "keys": {"a": "b"}, "apparaat": "GEHEIM"})
    post("/people", json={"name": "GEHEIM kind", "kind": "child", "birthDate": "2020-05-01T00:00:00Z"})
    assert client.patch("/situation", json={"relation": "married", "partnerIncome": 777}).status_code == 200
    assert client.put("/benefits/2026/zorgtoeslag", json={"status": "done", "received": 777}).status_code == 200
    lijst = post("/lists", json={"name": "GEHEIM lijst"})["_id"]
    post(f"/lists/{lijst}/items", json={"title": "GEHEIM taak"})
    client.get("/wealth")
    client.get("/tax/items?year=2026")


def alles(db) -> dict:
    """Alles in de database dat van A is."""
    uit = {}
    for naam in db.list_collection_names():
        uit[naam] = sorted(
            (d for d in db[naam].find() if A in (d.get(VELD), (d.get("metadata") or {}).get(VELD))), key=lambda d: str(d["_id"])
        )
    uit = {naam: docs for naam, docs in uit.items() if docs}
    uit["stukjes"] = sum(db[n].count_documents({}) for n in db.list_collection_names() if n.endswith(".chunks"))
    return uit


def ids(db) -> dict[str, list[str]]:
    """Per verzameling de ids van A, ook die van onderdelen (een loonperiode, een boeking)."""
    uit = {}
    per_soort = {}
    for naam, docs in alles(db).items():
        if naam in ("files", "labels"):  # deels van het huis, deels van één persoon
            for d in docs:
                soort = " ".join([naam, d.get("list", ""), "eigen" if EIGENAAR in d else "huis"])
                per_soort.setdefault(soort, []).append(d)
        elif naam != "stukjes":
            per_soort[naam] = docs
    for naam, docs in per_soort.items():
        uit[naam] = [str(d["_id"]) for d in docs] + [
            str(o[k]) for d in docs for v in d.values() if isinstance(v, list) for o in v if isinstance(o, dict)
            for k in ("id", "fileId") if k in o
        ]
    return uit


D = "2026-01-01T00:00:00Z"
# Geldige inhoud voor alle wijzigingen; elk adres pakt degene die erbij past
LIJVEN = [
    {"json": lijf} for lijf in (
        {}, {"shared": True}, {"done": True}, {"name": "Gekaapt"}, {"title": "Gekaapt"}, {"notes": "Gekaapt"}, {"employer": "Gekaapt"}, {"date": D, "amount": 1},
        {"since": D, "salary": 1}, {"kind": "cost", "date": D, "amount": 1}, {"into": str(ObjectId())},
        {"name": "Gekaapt", "kind": "child"},
    )
] + [
    {"files": {"bestand": ("x.png", b"\x89PNG\r\n\x1a\n" + b"x" * 50)}},
    {"files": {"bestand": ("x.pdf", pdf())}},
    {"data": {"soort": "other"}},
]
VAST = {"year": "2026", "jaar": "2026", "date": "2026-01-01", "datum": "2026-01-01"}


# Een back-up is een zip (zie test_samen.py), weggaan verhuist je eigen gegevens, en een widget heeft een eigen
# code (zie test_widget.py)
OVERSLAAN = {"/backup", "/household/leave", "/widget/onderhoud", "/widget/lijstjes"}


def klop_overal_aan(client, main_app, proef: set[str], verboden) -> None:
    """Elk adres met elk van deze ids. Geen enkel verzoek mag lukken of iets prijsgeven."""
    for pad, methodes in main_app.openapi()["paths"].items():
        variabel = re.findall(r"\{(\w+)\}", pad)
        for methode, uitleg in methodes.items():
            if pad in OVERSLAAN:
                continue
            if set(variabel) <= set(VAST):  # geen id: dan alleen kijken of er iets tussen staat
                if methode == "get":
                    antwoord = client.get(pad.format(**VAST), params={"year": 2026, "include_archived": True})
                    assert antwoord.status_code == 200, pad
                    assert not verboden(antwoord.text), pad
                continue
            is_json = "application/json" in (uitleg.get("requestBody") or {"content": ["application/json"]})["content"]
            lijven = [{}] if methode in ("get", "delete") else [lijf for lijf in LIJVEN if ("json" in lijf) == is_json]
            codes = set()
            for i in proef:
                for lijf in lijven:
                    antwoord = client.request(methode, pad.format(**{v: VAST.get(v, i) for v in variabel}), **lijf)
                    assert antwoord.status_code >= 400 or antwoord.json() == [], f"{methode} {pad} lukte: {antwoord.text[:100]}"
                    assert not verboden(antwoord.text), f"{methode} {pad}"
                    codes.add(antwoord.status_code)
            # Zonder 404 is er alleen op de inhoud afgekeurd en is er niets bewezen: zet er iets bij in LIJVEN
            assert codes & {404, 200}, f"{methode} {pad} gaf alleen {codes}"


def test_huisgenoot_komt_niet_bij_je_geld(app):
    """Carla woont bij Anna. Mijn huis is van samen, maar van het geld ziet ze niets zolang Anna het niet deelt."""
    wordt, db, main_app = app
    vul(wordt(ANNA))
    client = wordt(CARLA)
    assert "GEHEIM ketel" in client.get("/assets").text
    client.get("/tax/items?year=2026")
    van_geld = {naam: lijst for naam, lijst in ids(db).items() if naam in GELD}
    assert set(van_geld) == GELD
    prive = {i for lijst in van_geld.values() for i in lijst}
    voor = alles(db)
    klop_overal_aan(client, main_app, {i for lijst in van_geld.values() for i in (lijst[0], lijst[-1])},
                    lambda tekst: any(i in tekst for i in prive))
    assert alles(db) == voor


GELD = {"contracts", "labels contract_category eigen", "accounts", "jobs", "businesses", "tax_items", "files  eigen",
        "documenten.files", "push_abonnementen", "benefits", "insights", "situations", "todo_lists"}


def test_b_komt_nergens_bij(app):
    wordt, db, main_app = app
    vul(wordt(ANNA))
    voor, per_soort = alles(db), ids(db)
    van_a = {i for lijst in per_soort.values() for i in lijst}
    # Van elke soort één echt gegeven en één onderdeel is genoeg om overal mee aan te kloppen
    proef = {i for naam, lijst in per_soort.items() for i in {lijst[0], *([] if naam.startswith("labels") else [lijst[-1]])}}
    assert len(voor) >= 14, "vul() moet elke module raken"
    client = wordt(BRAM)
    klop_overal_aan(client, main_app, proef, lambda tekst: "GEHEIM" in tekst or any(i in tekst for i in van_a))
    assert alles(db) == voor, "B heeft iets van A veranderd"


def test_b_kan_niet_verwijzen_naar_iets_van_a(app):
    wordt, db, _ = app
    vul(wordt(ANNA))
    van_a = ids(db)
    client = wordt(BRAM)
    prijs = [{"amount": 1, "per": "month", "since": "2025-01-01T00:00:00Z"}]
    assert client.post("/tasks", json={"assetId": van_a["assets"][0], "title": "x", "every": 1, "unit": "days", "nextDue": "2026-01-01T00:00:00Z"}).status_code == 404
    assert client.post("/contracts", json={"kind": "contract", "name": "x", "prices": prijs, "accountId": van_a["accounts"][0]}).status_code in (404, 422)
    eigen = client.post("/accounts", json={"name": "Van B"}).json()["_id"]
    assert client.post(f"/accounts/{eigen}/merge", json={"into": van_a["accounts"][0]}).status_code in (404, 422)


def test_zelfde_namen_naast_elkaar(app):
    wordt, _, _ = app
    for wie in (ANNA, BRAM):
        assert wordt(wie).post("/rooms", json={"name": "Keuken"}).status_code == 201
        assert wordt(wie).post("/rooms", json={"name": "Keuken"}).status_code == 409


def test_melding_gaat_alleen_naar_het_eigen_huishouden(app, monkeypatch):
    from kern import meldingen

    wordt, _, _ = app
    vul(wordt(ANNA))
    wordt(BRAM).post("/push/abonnementen", json={"endpoint": "https://push.example/van-b", "keys": {"a": "b"}})
    taak_van_b = wordt(BRAM).post("/assets", json={"name": "Lamp", "locations": ["Hal"]}).json()["_id"]
    wordt(BRAM).post("/tasks", json={"assetId": taak_van_b, "title": "Vervangen", "every": 1, "unit": "days", "nextDue": "2025-01-01T00:00:00Z"})
    verstuurd = []
    monkeypatch.setattr(meldingen, "webpush", lambda subscription_info, data, **_: verstuurd.append((subscription_info["endpoint"], data)))
    antwoord = wordt(ANNA).post("/push/dagelijks").json()
    assert len(antwoord["personen"]) == 3
    assert verstuurd
    assert all(("GEHEIM" in tekst) == ("GEHEIM" in adres) for adres, tekst in verstuurd)
    assert any("Lamp" in tekst for _, tekst in verstuurd)
    aantal = len(verstuurd)
    wordt(ANNA).post("/push/dagelijks")
    assert len(verstuurd) == aantal, "niet twee keer op een dag"


def test_na_een_verzoek_is_er_geen_huishouden_meer(app):
    wordt, _, _ = app
    wordt(ANNA).get("/assets")
    with pytest.raises(GeenHuishouden):
        huishouden.huidig()


def test_looncontract_met_document_verwijderen(app):
    """Ging in stap 2 mis: het contract verdween, maar daarna volgde een fout en het document bleef staan."""
    wordt, db, _ = app
    client = wordt(ANNA)
    baan = client.post("/jobs", json={"employer": "Bedrijf", "term": {"since": "2025-01-01T00:00:00Z", "salary": 1}}).json()
    client.post(f"/jobs/{baan['_id']}/terms", json={"since": "2026-01-01T00:00:00Z", "salary": 2})
    pad = f"/jobs/{baan['_id']}/terms/{baan['terms'][0]['id']}"
    client.post(f"{pad}/document", files={"bestand": ("c.pdf", pdf())})
    assert db["documenten.files"].count_documents({}) == 1
    antwoord = client.delete(pad)
    assert antwoord.status_code == 200 and len(antwoord.json()["terms"]) == 1
    assert db["documenten.files"].count_documents({}) == 0
