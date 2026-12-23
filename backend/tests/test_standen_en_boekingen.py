"""Elke stand op één plek (balances), elke boeking op één plek (transactions), en de oude gegevens ernaartoe."""
import pytest
from bson import ObjectId
from conftest import ANNA, A, dag

from kern.huishouden import EIGENAAR, VELD, als
from modules.aangifte import box3
from modules.inkomen.gegevens import beginwaarden as neem_boekingen_over
from modules.vermogen.module import beginwaarden as neem_standen_over

VAN = {VELD: A, EIGENAAR: ANNA}


@pytest.fixture
def anna(app):
    wordt, db, _ = app
    with als(A, ANNA):
        yield wordt(ANNA), db


def standen_in_db(db):
    return {s["date"]: s["amount"] for s in db["balances"].find()}


def oud(db, posten, balances=()):
    """Zoals het er vóór balances stond: standen in de rekening en in de posten."""
    rekening = db["accounts"].insert_one({"name": "Spaar", "type": "savings", "order": 0, "balances": list(balances), **VAN}).inserted_id
    vorige = None
    for jaar, (begin, eind) in posten.items():
        vorige = db["tax_items"].insert_one({
            "year": jaar, "kind": "bank", "title": "Spaar", "status": "expected", "recurring": True, "amount": begin, "documents": [],
            "box3": {"accountNumber": "NL01", "endValue": eind, "interest": 5}, "previousId": vorige,
            "source": {"type": "account", "id": rekening}, **VAN,
        }).inserted_id
    return rekening


def cijfers(client, jaar):
    post, = client.get(f"/tax/items?year={jaar}").json()
    return post["amount"], post["box3"]["endValue"]


def wijzig(client, jaar, **velden):
    """Zoals het formulier: alles meesturen, met een paar dingen anders."""
    post, = client.get(f"/tax/items?year={jaar}").json()
    amount = velden.pop("amount", post["amount"])
    r = client.patch(f"/tax/items/{post['_id']}", json={"kind": "bank", "amount": amount, "box3": {**post["box3"], **velden}})
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Standen ----------

def test_oude_standen_gaan_over_en_blijven_gelijk(anna):
    client, db = anna
    oud(db, {2025: (100, 200), 2026: (200, None)}, [{"date": dag(2026, 6, 1), "amount": 250}])
    for _ in range(2):  # bij elke start
        neem_standen_over()
        assert standen_in_db(db) == {dag(2025, 1, 1): 100, dag(2026, 1, 1): 200, dag(2026, 6, 1): 250}
    assert (cijfers(client, 2025), cijfers(client, 2026)) == ((100, 200), (200, None))
    rekening, = client.get("/wealth").json()["accounts"]
    assert rekening["current"]["amount"] == 250
    assert [s["amount"] for s in rekening["balances"]] == [250]
    assert [(j["year"], j["start"], j["end"]) for j in rekening["years"]] == [(2026, 200, None), (2025, 100, 200)]


def test_oude_standen_die_verschillen_blijven_allebei(anna):
    client, db = anna
    oud(db, {2025: (100, 200), 2026: (190, None)})
    neem_standen_over()
    assert (cijfers(client, 2025), cijfers(client, 2026)) == ((100, 200), (190, None))


def test_verwijderde_of_gewijzigde_stand_komt_niet_terug_bij_een_nieuwe_start(anna):
    client, db = anna
    rekening = oud(db, {2026: (200, None)}, [{"date": dag(2026, 6, 1), "amount": 250}])
    neem_standen_over()
    assert client.delete(f"/accounts/{rekening}/balances/2026-06-01").status_code == 200
    wijzig(client, 2026, amount=210)
    neem_standen_over()
    assert standen_in_db(db) == {dag(2026, 1, 1): 210}
    # Wat de vorige versie tijdens een update nog bewaarde komt wel mee
    db["accounts"].update_one({}, {"$push": {"balances": {"date": dag(2026, 7, 1), "amount": 300}}})
    neem_standen_over()
    assert standen_in_db(db) == {dag(2026, 1, 1): 210, dag(2026, 7, 1): 300}


def test_eindstand_en_beginstand_erna_zijn_een_getal(anna):
    client, db = anna
    oud(db, {2025: (100, None), 2026: (None, None)})
    neem_standen_over()
    wijzig(client, 2025, endValue=200)
    assert cijfers(client, 2026) == (200, None)
    wijzig(client, 2026, interest=9)  # alleen de rente: de standen blijven waar ze staan
    assert standen_in_db(db) == {dag(2025, 1, 1): 100, dag(2025, 12, 31): 200}
    wijzig(client, 2026, amount=220)
    assert (cijfers(client, 2025), cijfers(client, 2026)) == ((100, 220), (220, None))
    wijzig(client, 2025, endValue=None)
    assert (cijfers(client, 2025), cijfers(client, 2026)) == ((100, None), (None, None))
    assert db["tax_items"].count_documents({"box3.endValue": {"$ne": None}}) == 0


def test_post_verwijderd_dan_blijft_de_stand_bij_vermogen(anna):
    client, db = anna
    oud(db, {2026: (200, None)})
    neem_standen_over()
    post, = client.get("/tax/items?year=2026").json()
    assert client.delete(f"/tax/items/{post['_id']}").status_code == 204
    rekening, = client.get("/wealth").json()["accounts"]
    assert (rekening["current"]["amount"], [s["amount"] for s in rekening["balances"]]) == (200, [200])


def test_post_wordt_iets_anders_en_houdt_zijn_bedrag(anna):
    client, db = anna
    oud(db, {2026: (200, None)})
    neem_standen_over()
    post = wijzig(client, 2026, amount=300)
    r = client.patch(f"/tax/items/{post['_id']}", json={"kind": "other"}).json()
    assert (r["amount"], r["accountId"]) == (300, None)
    r = client.patch(f"/tax/items/{post['_id']}", json={"kind": "bank"}).json()
    assert r["amount"] == 300 and r["accountId"]


def test_nieuwe_post_bij_aangifte_zet_zijn_stand_bij_de_rekening(anna):
    client, db = anna
    client.post("/tax/items", json={"year": 2026, "kind": "bank", "title": "Spaar", "amount": 400, "box3": {"endValue": 500}})
    assert standen_in_db(db) == {dag(2026, 1, 1): 400, dag(2026, 12, 31): 500}
    assert box3.met_standen(list(db["tax_items"].find()))[0]["amount"] == 400


def test_samenvoegen_en_verwijderen_nemen_de_standen_mee(anna):
    client, db = anna
    a, b = (client.post("/accounts", json={"name": n, "type": "home", "balances": s}).json()["_id"] for n, s in (
        ("A", [{"date": "2026-01-01T00:00:00Z", "amount": 1}, {"date": "2026-02-01T00:00:00Z", "amount": 2}]),
        ("B", [{"date": "2026-01-01T00:00:00Z", "amount": 3}]),
    ))
    assert client.post(f"/accounts/{a}/merge", json={"into": b}).status_code == 200
    assert standen_in_db(db) == {dag(2026, 1, 1): 3, dag(2026, 2, 1): 2}
    assert client.delete(f"/accounts/{b}").status_code == 204
    assert standen_in_db(db) == {}


# ---------- Boekingen ----------

def test_oude_ontvangsten_en_kosten_gaan_over(anna):
    client, db = anna
    een, twee = str(ObjectId()), str(ObjectId())
    zaak = db["businesses"].insert_one({"name": "Klus", "entries": [
        {"id": een, "kind": "revenue", "date": dag(2026, 3, 1), "amount": 500, "description": "Schuur"},
        {"id": twee, "kind": "cost", "date": dag(2026, 4, 1), "amount": 200, "description": None},
    ], **VAN}).inserted_id
    neem_boekingen_over()
    zzp, = client.get("/income?year=2026").json()["businesses"]
    assert [(e["id"], e["kind"], e["amount"], e["description"]) for e in zzp["entries"]] == [
        (twee, "cost", 200, None), (een, "revenue", 500, "Schuur"),
    ]
    assert zzp["year"] == {"revenue": 500, "costs": 200, "profit": 300, "count": 2}
    # Verwijderd en gewijzigd blijft zo, ook na een nieuwe start
    client.delete(f"/businesses/{zaak}/entries/{twee}")
    client.put(f"/businesses/{zaak}/entries/{een}", json={"kind": "revenue", "date": "2026-03-01T00:00:00Z", "amount": 600})
    neem_boekingen_over()
    zzp, = client.get("/income?year=2026").json()["businesses"]
    assert zzp["year"] == {"revenue": 600, "costs": 0, "profit": 600, "count": 1}
    assert client.delete(f"/businesses/{zaak}").status_code == 204
    assert db["transactions"].count_documents({}) == 0


def test_boeking_van_een_andere_onderneming_kun_je_zo_niet_wijzigen(anna):
    client, _ = anna
    a, b = (client.post("/businesses", json={"name": n}).json()["_id"] for n in "AB")
    nieuw = {"kind": "revenue", "date": "2026-03-01T00:00:00Z", "amount": 1}
    boeking = client.post(f"/businesses/{a}/entries", json=nieuw).json()["entries"][0]["id"]
    assert client.put(f"/businesses/{b}/entries/{boeking}", json=nieuw).status_code == 404
    client.delete(f"/businesses/{b}/entries/{boeking}")
    assert client.get("/income?year=2026").json()["businesses"][0]["year"]["count"] == 1
