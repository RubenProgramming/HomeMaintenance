"""Samen een huishouden: inloggen, delen, uitnodigen, en weer uit elkaar."""
import io
import time
import zipfile

import jwt
import pytest
from bson import ObjectId
from conftest import ANNA, BRAM, CARLA, A, B, dag
from cryptography.hazmat.primitives.asymmetric import rsa
from pymongo.errors import OperationFailure
from test_huishouden import ids, vul

from kern import backup, kopie, samenwonen, wie
from kern.huishouden import EIGENAAR, GEDEELD, VELD, als
from modules.lijstjes.regels import zorg_voor_algemene_lijst

TEAM = "https://mijnteam.cloudflareaccess.com"
SOORTEN = ("contracts", "accounts", "jobs", "businesses")


# ---------- Delen ----------

def test_delen_en_weer_prive(app):
    wordt, db, _ = app
    vul(wordt(ANNA))
    eigen = {soort: ids(db)[soort][0] for soort in SOORTEN}
    for soort, id_ in eigen.items():
        assert wordt(CARLA).put(f"/{soort}/{id_}/shared", json={"shared": True}).status_code == 404
        assert wordt(ANNA).put(f"/{soort}/{id_}/shared", json={"shared": True}).status_code == 204
        assert wordt(BRAM).put(f"/{soort}/{id_}/shared", json={"shared": False}).status_code == 404

    carla = wordt(CARLA)
    contract = carla.get("/contracts").json()[0]
    assert (contract["_id"], contract["shared"], contract["ownerId"]) == (eigen["contracts"], True, str(ANNA))
    vermogen = carla.get("/wealth").json()
    assert [r["_id"] for r in vermogen["accounts"]] == [eigen["accounts"]] and vermogen["accounts"][0]["contractCount"] == 1
    assert vermogen["now"]["total"] == wordt(ANNA).get("/wealth").json()["now"]["total"] == 777
    inkomen = wordt(CARLA).get("/income?year=2026").json()
    assert inkomen["jobs"][0]["employer"] == "GEHEIM bv" and inkomen["businesses"][0]["name"] == "GEHEIM zaak"
    assert inkomen["net"] == wordt(ANNA).get("/income?year=2026").json()["net"]
    assert wordt(CARLA).get(f"/contracts/{eigen['contracts']}/document").status_code == 200
    # Aangifte blijft van ieder zelf, en Bram ziet nog steeds niets
    assert "GEHEIM" not in wordt(CARLA).get("/tax/items?year=2026").text
    assert all("GEHEIM" not in wordt(BRAM).get(pad).text for pad in ("/contracts", "/wealth", "/income"))

    for soort, id_ in eigen.items():
        assert wordt(ANNA).put(f"/{soort}/{id_}/shared", json={"shared": False}).status_code == 204
    assert all("GEHEIM" not in wordt(CARLA).get(pad).text for pad in ("/contracts", "/wealth", "/income"))


def test_iets_van_een_ander_wijzigen(app):
    """Een gedeeld gegeven mag je bijwerken, en dat komt in de aangifte van de eigenaar. Weggooien mag niet."""
    wordt, db, _ = app
    vul(wordt(ANNA))
    rekening, contract = ids(db)["accounts"][0], ids(db)["contracts"][0]
    for pad in (f"/accounts/{rekening}", f"/contracts/{contract}"):
        wordt(ANNA).put(f"{pad}/shared", json={"shared": True})
    carla = wordt(CARLA)
    assert carla.put(f"/accounts/{rekening}/balances", json={"date": "2026-01-01T00:00:00Z", "amount": 888}).status_code == 200
    stand = db["balances"].find_one({"accountId": ObjectId(rekening), "date": dag(2026, 1, 1)})
    assert (stand["amount"], stand[EIGENAAR]) == (888, ANNA)
    assert 888 in [p["amount"] for p in wordt(ANNA).get("/tax/items?year=2026").json()]
    carla = wordt(CARLA)
    assert carla.patch(f"/contracts/{contract}", json={"notes": "Samen bekeken"}).json()["ownerId"] == str(ANNA)
    for pad in (f"/accounts/{rekening}", f"/contracts/{contract}/definitief"):
        assert carla.delete(pad).status_code == 403
    assert carla.put(f"/contracts/{contract}/shared", json={"shared": False}).status_code == 404
    assert db["contracts"].count_documents({}) == db["accounts"].count_documents({}) == 1


def test_contract_van_de_een_op_de_rekening_van_de_ander(app):
    wordt, db, _ = app
    rekening = wordt(ANNA).post("/accounts", json={"name": "Samen"}).json()["_id"]
    contract = {"kind": "contract", "name": "Gas", "accountId": rekening,
                "prices": [{"amount": 1, "per": "month", "since": "2025-01-01T00:00:00Z"}]}
    assert wordt(CARLA).post("/contracts", json=contract).status_code in (404, 422)
    wordt(ANNA).put(f"/accounts/{rekening}/shared", json={"shared": True})
    assert wordt(CARLA).post("/contracts", json=contract).status_code == 201
    # Anna ziet het contract van Carla niet, dus ook niet in het aantal
    assert wordt(ANNA).get("/accounts").json()[0]["contractCount"] == 0
    assert wordt(CARLA).get("/accounts").json()[0]["contractCount"] == 1
    assert wordt(ANNA).delete(f"/accounts/{rekening}").status_code == 204
    assert db["contracts"].find_one({})["accountId"] is None


def test_rekening_van_de_ander_die_weer_prive_wordt(app, aan):
    wordt, db, _ = app
    rekening = wordt(ANNA).post("/accounts", json={"name": "Samen"}).json()["_id"]
    wordt(ANNA).put(f"/accounts/{rekening}/shared", json={"shared": True})
    prijs = [{"amount": 1, "per": "month", "since": "2025-01-01T00:00:00Z"}]
    contract = wordt(CARLA).post("/contracts", json={"kind": "contract", "name": "Gas", "accountId": rekening, "prices": prijs}).json()
    wordt(ANNA).put(f"/accounts/{rekening}/shared", json={"shared": False})
    # Het contract zelf blijft gewoon te wijzigen, ook als het formulier de rekening meestuurt
    for wijziging in ({"notes": "x"}, {"notes": "y", "accountId": rekening}):
        antwoord = wordt(CARLA).patch(f"/contracts/{contract['_id']}", json=wijziging)
        assert antwoord.status_code == 200 and antwoord.json()["accountId"] == rekening
    assert wordt(CARLA).post("/contracts", json={"kind": "contract", "name": "Nog een", "accountId": rekening, "prices": prijs}).status_code == 404
    # Uit elkaar: de verwijzing gaat eraf, ook als juist de ander weggaat
    assert wordt(ANNA).post("/household/leave").status_code == 204
    assert db["contracts"].find_one({})["accountId"] is None


def test_netto_per_persoon(app):
    """Twee lonen samen: de belasting blijft per persoon."""
    wordt, _, _ = app
    netto, banen = {}, {}
    for wie_, loon in ((ANNA, 300_000), (CARLA, 400_000)):
        banen[wie_] = wordt(wie_).post("/jobs", json={"employer": "Werk", "term": {"since": "2025-01-01T00:00:00Z", "salary": loon}}).json()
        netto[wie_] = wordt(wie_).get("/income?year=2026").json()["net"]
    for wie_, baan in banen.items():
        wordt(wie_).put(f"/jobs/{baan['_id']}/shared", json={"shared": True})
    samen = wordt(ANNA).get("/income?year=2026").json()
    assert samen["net"] == {k: netto[ANNA][k] + netto[CARLA][k] for k in netto[ANNA]}
    assert len(samen["jobs"]) == 2


# ---------- Bij elkaar en uit elkaar ----------

@pytest.fixture
def aan(monkeypatch):
    monkeypatch.setattr(wie, "instelling", lambda: {"iss": TEAM, "aud": "app"})


def alles_van(db, veld, waarde) -> dict:
    return {naam: db[naam].count_documents({"$or": [{veld: waarde}, {f"metadata.{veld}": waarde}]}) for naam in db.list_collection_names()}


def test_uitnodigen_en_samenvoegen(app, aan):
    wordt, db, _ = app
    vul(wordt(ANNA))
    vul(wordt(BRAM))
    wordt(BRAM).post("/rooms", json={"name": "Kelder"})
    wordt(BRAM).post("/assets", json={"name": "Maaier", "locations": ["Schuur"]})
    van_bram = alles_van(db, VELD, B)
    uitnodiging = wordt(ANNA).post("/household/invites").json()
    assert uitnodiging["code"] not in str(list(db["invites"].find()))
    assert wordt(BRAM).get(f"/household/join/{uitnodiging['code']}").json()["members"] == ["Anna", "Carla"]
    assert wordt(BRAM).post(f"/household/join/{uitnodiging['code']}").status_code == 204
    assert wordt(BRAM).post(f"/household/join/{uitnodiging['code']}").status_code == 404, "werkt één keer"

    assert not any(alles_van(db, VELD, B).values()) and not db["households"].find_one({"_id": B})
    huis = wordt(ANNA).get("/household").json()
    assert [(lid["name"], lid["me"]) for lid in huis["members"]] == [("Anna", True), ("Bram", False), ("Carla", False)]
    # Het huis van samen, de ruimte die allebei hadden één keer (en de lege kelder niet), en het geld nog van ieder apart
    assert len(wordt(ANNA).get("/assets").json()) == 3
    ruimtes = [r["name"] for r in wordt(ANNA).get("/rooms").json()]
    assert sorted(ruimtes) == ["GEHEIM zolder", "Schuur"]
    for wie_ in (ANNA, BRAM):
        assert len(wordt(wie_).get("/contracts").json()) == len(wordt(wie_).get("/wealth").json()["accounts"]) == 1
    assert db["contracts"].count_documents({EIGENAAR: BRAM, VELD: A}) == van_bram["contracts"]


def test_uit_elkaar(app, aan):
    wordt, db, _ = app
    vul(wordt(CARLA))
    with als(A, CARLA):
        zorg_voor_algemene_lijst()  # heeft iedereen, en hij gaat mee in plaats van dat er een tweede bij komt
    contract = ids(db)["contracts"][0]
    wordt(CARLA).put(f"/contracts/{contract}/shared", json={"shared": True})
    eigen = alles_van(db, EIGENAAR, CARLA)
    assert wordt(CARLA).post("/household/leave").status_code == 204
    nieuw = db["users"].find_one({"_id": CARLA})[VELD]
    assert nieuw != A
    assert alles_van(db, EIGENAAR, CARLA) == eigen
    assert db["contracts"].find_one({})[GEDEELD] is False and db["contracts"].find_one({})[VELD] == nieuw
    assert wordt(ANNA).get("/contracts").json() == []
    assert len(wordt(ANNA).get("/assets").json()) == 1 and wordt(CARLA).get("/assets").json() == []
    assert wordt(CARLA).get(f"/contracts/{contract}/document").status_code == 200
    assert wordt(CARLA).get("/rooms").json(), "een nieuw huis begint met de standaardruimtes"
    assert wordt(CARLA).post("/household/leave").status_code == 409, "je kunt niet weg als je alleen bent"


HUIS = ("assets", "tasks", "logs", "handleidingen.files", "bestanden.files")


def in_huis(db, huis) -> dict:
    """Hoeveel er per soort van dit huis is, zonder wat van één persoon is."""
    uit = {n: db[n].count_documents({"$or": [{VELD: huis}, {f"metadata.{VELD}": huis}]}) for n in HUIS}
    return {**uit, "files": db["files"].count_documents({VELD: huis, EIGENAAR: None})}


def weg(client, db, wie_, huis):
    assert client.post("/household/leave", json={"home": huis}).status_code == 204
    return db["users"].find_one({"_id": wie_})[VELD]


def test_weggaan_en_allebei_de_apparaten_houden(app, aan):
    wordt, db, _ = app
    vul(wordt(ANNA))
    voor, originelen = in_huis(db, A), {n: list(db[n].find()) for n in (*HUIS, "files", "handleidingen.chunks", "bestanden.chunks")}
    assert all(voor.values())
    nieuw = weg(wordt(CARLA), db, CARLA, "both")
    assert in_huis(db, A) == in_huis(db, nieuw) == voor
    assert all(db[n].find_one({"_id": d["_id"]}) == d for n, docs in originelen.items() for d in docs), "de originelen blijven zoals ze waren"

    # De kopie klopt helemaal: ruimte, categorie, taak, logboek en de inhoud van elk bestand
    def huis_van(client):
        a = client.get("/assets").json()[0]
        logs = client.get(f"/assets/{a['_id']}/logs").json()
        return a, client.get("/tasks").json(), logs

    (oud, oude_taken, oude_logs), (kopie, taken, logs) = huis_van(wordt(ANNA)), huis_van(wordt(CARLA))
    assert (kopie["name"], kopie["locations"], kopie["category"]) == (oud["name"], oud["locations"], oud["category"])
    assert kopie["_id"] != oud["_id"] and {t["assetId"] for t in taken} == {kopie["_id"]} and len(taken) == len(oude_taken)
    assert sorted((r.get("taskId") is not None, len(r["attachments"])) for r in logs) == sorted((r.get("taskId") is not None, len(r["attachments"])) for r in oude_logs)
    assert {r["taskId"] for r in logs if r.get("taskId")} == {t["_id"] for t in taken}
    van_a = {str(d["_id"]) for docs in originelen.values() for d in docs}
    assert not any(i in str([kopie, taken, logs]) for i in van_a), "nergens nog een verwijzing naar een origineel"
    assert wordt(CARLA).get(f"/assets/{kopie['_id']}/handleiding").content == wordt(ANNA).get(f"/assets/{oud['_id']}/handleiding").content

    # Daarna los van elkaar
    wordt(CARLA).patch(f"/assets/{kopie['_id']}", json={"name": "Van Carla"})
    wordt(CARLA).delete(f"/assets/{kopie['_id']}")
    wordt(CARLA).delete(f"/assets/{kopie['_id']}/definitief")
    assert in_huis(db, A) == voor and not any(in_huis(db, nieuw).values())
    assert wordt(ANNA).get(f"/assets/{oud['_id']}/handleiding").status_code == 200


def test_weggaan_met_de_apparaten(app, aan):
    wordt, db, _ = app
    vul(wordt(ANNA))
    voor = in_huis(db, A)
    contract = wordt(ANNA).get("/contracts").json()
    nieuw = weg(wordt(CARLA), db, CARLA, "take")
    assert in_huis(db, nieuw) == voor and not any(in_huis(db, A).values())
    assert wordt(CARLA).get("/assets").json()[0]["locations"] == ["GEHEIM zolder"]
    assert wordt(ANNA).get("/assets").json() == [] and wordt(ANNA).get("/rooms").json()
    assert wordt(ANNA).get("/contracts").json() == contract and wordt(CARLA).get("/contracts").json() == [], "geld blijft van ieder zelf"


@pytest.mark.parametrize("stap", ["_kopieer_inhoud", "_neem_mee"])
def test_kopieren_dat_halverwege_stopt(app, aan, monkeypatch, stap):
    wordt, db, _ = app
    vul(wordt(ANNA))
    voor, waar = in_huis(db, A), kopie if stap == "_kopieer_inhoud" else samenwonen
    echt, keer = getattr(waar, stap), []

    def stopt(*args, **opties):
        keer.append(1)
        if len(keer) > 1 or stap == "_neem_mee":
            raise RuntimeError("geen verbinding")
        return echt(*args, **opties)

    monkeypatch.setattr(waar, stap, stopt)
    with pytest.raises(RuntimeError):
        wordt(CARLA).post("/household/leave", json={"home": "both"})
    assert db["users"].find_one({"_id": CARLA})[VELD] == A and in_huis(db, A) == voor
    monkeypatch.setattr(waar, stap, echt)
    nieuw = weg(wordt(CARLA), db, CARLA, "take")  # een andere keuze telt niet meer: het was al begonnen
    assert in_huis(db, A) == in_huis(db, nieuw) == voor
    for opslag in ("handleidingen", "bestanden"):
        assert db[f"{opslag}.chunks"].count_documents({}) == 2 * voor[f"{opslag}.files"]


def test_kopie_past_niet(app, aan, monkeypatch):
    """Is de database vol, dan is er niets veranderd en kun je iets anders kiezen."""
    wordt, db, _ = app
    vul(wordt(ANNA))
    alles = {n: db[n].count_documents({}) for n in db.list_collection_names()}
    echt = kopie._kopieer_inhoud

    def vol(*args):
        echt(*args)
        raise OperationFailure("you are over your space quota", 8000)

    monkeypatch.setattr(kopie, "_kopieer_inhoud", vol)
    antwoord = wordt(CARLA).post("/household/leave", json={"home": "both"})
    assert antwoord.status_code == 503 and "niets veranderd" in antwoord.json()["detail"]
    assert {n: db[n].count_documents({}) for n in db.list_collection_names()} == alles
    assert not any(in_huis(db, weg(wordt(CARLA), db, CARLA, "stay")).values())


def test_verhuizing_die_halverwege_stopt_kun_je_overdoen(app, aan, monkeypatch):
    wordt, db, _ = app
    vul(wordt(BRAM))
    code = wordt(ANNA).post("/household/invites").json()["code"]
    echt = samenwonen._neem_mee
    monkeypatch.setattr(samenwonen, "_neem_mee", lambda *_, **__: (_ for _ in ()).throw(RuntimeError("geen verbinding")))
    with pytest.raises(RuntimeError):
        wordt(BRAM).post(f"/household/join/{code}")
    assert db["users"].find_one({"_id": BRAM})[VELD] == B
    monkeypatch.setattr(samenwonen, "_neem_mee", echt)
    assert wordt(BRAM).post(f"/household/join/{code}").status_code == 204
    assert not any(alles_van(db, VELD, B).values())


def test_uitnodiging_intrekken_en_van_jezelf(app, aan):
    wordt, _, _ = app
    uitnodiging = wordt(ANNA).post("/household/invites").json()
    assert wordt(CARLA).get(f"/household/join/{uitnodiging['code']}").json()["mine"] is True
    assert wordt(CARLA).post(f"/household/join/{uitnodiging['code']}").status_code == 409
    assert wordt(BRAM).delete(f"/household/invites/{uitnodiging['_id']}").status_code == 404
    assert wordt(ANNA).delete(f"/household/invites/{uitnodiging['_id']}").status_code == 204
    assert wordt(BRAM).get(f"/household/join/{uitnodiging['code']}").status_code == 404


def test_zonder_inloggen_geen_uitnodiging(app):
    """Zolang de app niet weet wie er inlogt, zou je vriendin alles van jou zien."""
    wordt, _, _ = app
    assert wordt(ANNA).post("/household/invites").status_code == 409


# ---------- Back-up ----------

def test_ieder_een_back_up_van_zijn_eigen_deel(app):
    wordt, db, _ = app
    vul(wordt(ANNA))
    vul(wordt(CARLA))
    vul(wordt(BRAM))
    zip_ = wordt(ANNA).get("/backup").content
    overzicht = backup.controleer(io.BytesIO(zip_))
    assert overzicht["van"] == {VELD: str(A), EIGENAAR: str(ANNA)}
    assert (overzicht["aantallen"]["contracts"], overzicht["aantallen"]["assets"]) == (1, 2)
    assert "households" not in overzicht["aantallen"] and "instellingen" not in overzicht["aantallen"]
    with zipfile.ZipFile(io.BytesIO(zip_)) as inhoud:
        alles = b"".join(inhoud.read(naam) for naam in inhoud.namelist())
    assert BRAM.binary not in alles and B.binary not in alles and CARLA.binary not in alles

    voor = {naam: sorted(db[naam].find(), key=lambda d: str(d["_id"])) for naam in db.list_collection_names()}
    db["contracts"].delete_many({EIGENAAR: ANNA})
    db["assets"].update_many({VELD: A}, {"$set": {"name": "Weg"}})
    backup.zet_terug(db, io.BytesIO(zip_))
    voor["instellingen"] = na_instellingen = sorted(db["instellingen"].find(), key=lambda d: str(d["_id"]))
    assert na_instellingen
    assert {naam: sorted(db[naam].find(), key=lambda d: str(d["_id"])) for naam in voor} == voor


def test_back_up_van_iemand_die_er_niet_meer_is(app):
    wordt, db, _ = app
    zip_ = wordt(CARLA).get("/backup").content
    db["users"].update_one({"_id": CARLA}, {"$set": {VELD: B}})
    with pytest.raises(backup.BackupFout, match="niet in dit huishouden"):
        backup.zet_terug(db, io.BytesIO(zip_))


# ---------- Inloggen ----------

SLEUTEL = rsa.generate_private_key(public_exponent=65537, key_size=2048)
ANDERE = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def token(email="anna@example.com", sleutel=SLEUTEL, **anders):
    nu = int(time.time())
    return jwt.encode({"iss": TEAM, "aud": ["app"], "email": email, "iat": nu, "exp": nu + 60, **anders}, sleutel, "RS256", {"kid": "1"})


@pytest.fixture
def echte_app(monkeypatch, request):
    """De app met echt inloggen. Alleen het ophalen van de sleutels bij Cloudflare is nagemaakt."""
    echte_bepaal = wie.bepaal
    wordt, db, _ = request.getfixturevalue("app")
    monkeypatch.setattr(wie, "bepaal", echte_bepaal)
    adressen = []

    class Sleutels:
        def __init__(self, adres, **_):
            adressen.append(adres)

        def get_signing_key_from_jwt(self, _):
            return type("Sleutel", (), {"key": SLEUTEL.public_key()})

    monkeypatch.setattr(jwt, "PyJWKClient", Sleutels)
    monkeypatch.setattr(wie, "_sleutels", {})
    db["meta"].insert_one({"_id": "eerste-persoon", EIGENAAR: ANNA})
    db["users"].update_one({"_id": ANNA}, {"$set": {"email": None}})

    def vraag(methode, pad, bewijs=None, **wat):
        return wordt(None).request(methode, pad, headers={"X-Access-Token": bewijs} if bewijs else {}, **wat)

    return vraag, db, adressen


def test_inloggen_aanzetten(echte_app):
    vraag, db, adressen = echte_app
    # Nog niet aan: iedereen is de eerste persoon, zoals het altijd was
    vraag("POST", "/contracts", json={"kind": "contract", "name": "Gas", "prices": [{"amount": 1, "per": "month", "since": "2025-01-01T00:00:00Z"}]})
    assert vraag("GET", "/household").json()["canEnable"] is None
    assert vraag("POST", "/household/sign-in").status_code == 409
    assert vraag("GET", "/household", token("Anna@Example.com")).json()["canEnable"] == "anna@example.com"
    assert vraag("POST", "/household/sign-in", token("Anna@Example.com")).status_code == 204
    assert adressen == [f"{TEAM}/cdn-cgi/access/certs"]

    # Nu telt wie je bent
    assert vraag("GET", "/contracts").status_code == 401
    assert [c["name"] for c in vraag("GET", "/contracts", token()).json()] == ["Gas"]
    nieuw = vraag("GET", "/household", token("nieuw@example.com")).json()
    assert [lid["email"] for lid in nieuw["members"]] == ["nieuw@example.com"]
    assert vraag("GET", "/contracts", token("nieuw@example.com")).json() == []
    assert vraag("GET", "/rooms", token("nieuw@example.com")).json()
    # Een ander kan het niet overnemen
    assert vraag("POST", "/household/sign-in", token("nieuw@example.com")).status_code == 204
    assert db["users"].find_one({"_id": ANNA})["email"] == "anna@example.com"


def test_vals_bewijs(echte_app):
    vraag, _, _ = echte_app
    vraag("POST", "/household/sign-in", token())
    nu = int(time.time())
    for vals in (token(sleutel=ANDERE), token(aud=["andere-app"]), token(iss="https://ander.cloudflareaccess.com"),
                 token(exp=nu - 100, iat=nu - 200), token(email=""), token(email=None), "onzin",
                 jwt.encode({"iss": TEAM, "aud": "app", "email": "anna@example.com", "iat": nu, "exp": nu + 60}, None, "none")):
        assert vraag("GET", "/contracts", vals).status_code == 401


def test_aanzetten_alleen_met_cloudflare(echte_app):
    vraag, db, adressen = echte_app
    for iss in ("https://kwaad.example", "https://kwaad.example/.cloudflareaccess.com", "http://mijnteam.cloudflareaccess.com"):
        assert vraag("POST", "/household/sign-in", token(iss=iss)).status_code == 409
    assert vraag("POST", "/household/sign-in", token(sleutel=ANDERE)).status_code == 409
    assert adressen == [f"{TEAM}/cdn-cgi/access/certs"], "nooit sleutels ophalen bij een ander adres"
    assert not db["instellingen"].find_one({"_id": "inloggen"})
