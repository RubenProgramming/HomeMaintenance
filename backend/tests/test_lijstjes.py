"""Lijstjes: taken toevoegen, afvinken en terugzetten, en een lijst delen met je huisgenoot."""
from datetime import date

from conftest import ANNA, BRAM, CARLA, A, B

from kern.huishouden import als
from modules.lijstjes.lezen import lijstjes
from modules.lijstjes.melding import melding
from modules.lijstjes.regels import zorg_voor_algemene_lijst

D = "2026-12-31T00:00:00Z"


def maak(client, naam="Boodschappen", *taken) -> str:
    lijst = client.post("/lists", json={"name": naam}).json()["_id"]
    for taak in taken:
        assert client.post(f"/lists/{lijst}/items", json={"title": taak}).status_code == 201
    return lijst


def titels(lijst: dict) -> list[str]:
    return [t["title"] for t in lijst["items"]]


def test_lijstjes_staan_op_volgorde_van_maken(app):
    client = app[0](ANNA)
    assert client.get("/lists").json() == []
    for naam in ("Boodschappen", "Klussen", "Vakantie"):
        maak(client, naam)
    assert [lijst["name"] for lijst in client.get("/lists").json()] == ["Boodschappen", "Klussen", "Vakantie"]
    assert client.post("/lists", json={"name": "  "}).status_code == 422


def test_afvinken_en_weer_open(app):
    client = app[0](ANNA)
    lijst = maak(client, "Boodschappen", "Melk", "Brood")
    melk, brood = client.get("/lists").json()[0]["items"]
    na = client.patch(f"/lists/{lijst}/items/{brood['id']}", json={"done": True}).json()
    assert [bool(t["doneAt"]) for t in na["items"]] == [False, True]
    na = client.patch(f"/lists/{lijst}/items/{brood['id']}", json={"done": False}).json()
    assert na["items"] == [melk, brood]


def test_taak_wijzigen_laat_de_rest_staan(app):
    client = app[0](ANNA)
    lijst = maak(client, "Klussen", "Lamp", "Deur")
    lamp = client.get("/lists").json()[0]["items"][0]
    pad = f"/lists/{lijst}/items/{lamp['id']}"
    client.patch(pad, json={"dueDate": D, "notes": "E27"})
    na = client.patch(pad, json={"title": "Lamp gang"}).json()
    assert titels(na) == ["Lamp gang", "Deur"]
    assert (na["items"][0]["dueDate"], na["items"][0]["notes"]) == (D, "E27")
    assert client.patch(pad, json={"dueDate": None}).json()["items"][0]["dueDate"] is None
    for fout in ({}, {"title": ""}, {"title": None}, {"done": None}):
        assert client.patch(pad, json=fout).status_code == 422


def test_verwijderen_en_terug_op_de_oude_plek(app):
    client = app[0](ANNA)
    lijst = maak(client, "Boodschappen", "Melk", "Brood", "Kaas")
    brood = client.get("/lists").json()[0]["items"][1]["id"]
    assert titels(client.delete(f"/lists/{lijst}/items/{brood}").json()) == ["Melk", "Kaas"]
    assert client.delete(f"/lists/{lijst}/items/{brood}").status_code == 404
    terug = client.post(f"/lists/{lijst}/items", json={"title": "Brood", "position": 1}).json()
    assert titels(terug) == ["Melk", "Brood", "Kaas"]


def test_afgeronde_taken_wissen(app):
    client = app[0](ANNA)
    lijst = maak(client, "Boodschappen", "Melk")
    client.post(f"/lists/{lijst}/items", json={"title": "Brood", "done": True})
    assert titels(client.delete(f"/lists/{lijst}/done").json()) == ["Melk"]


def test_samen_in_een_gedeelde_lijst(app):
    wordt, _, _ = app
    lijst = maak(wordt(ANNA), "Boodschappen", "Melk")
    maak(wordt(ANNA), "Cadeau voor Carla", "Verrassing")
    assert wordt(CARLA).get("/lists").json() == []
    assert wordt(ANNA).put(f"/lists/{lijst}/shared", json={"shared": True}).status_code == 204

    carla = wordt(CARLA)
    [gezien] = carla.get("/lists").json()
    assert (gezien["name"], gezien["ownerId"], gezien["shared"]) == ("Boodschappen", str(ANNA), True)
    assert carla.post(f"/lists/{lijst}/items", json={"title": "Brood"}).status_code == 201
    assert carla.patch(f"/lists/{lijst}/items/{gezien['items'][0]['id']}", json={"done": True}).status_code == 200
    assert carla.delete(f"/lists/{lijst}").status_code == 403

    van_anna = wordt(ANNA).get("/lists").json()[0]
    assert [(t["title"], bool(t["doneAt"])) for t in van_anna["items"]] == [("Melk", True), ("Brood", False)]
    assert wordt(ANNA).delete(f"/lists/{lijst}").status_code == 204
    assert wordt(CARLA).get("/lists").json() == []
    wordt(ANNA).post("/lists", json={"name": "Meteen samen", "shared": True})
    assert [lijst["name"] for lijst in wordt(CARLA).get("/lists").json()] == ["Meteen samen"]


def test_leesfunctie_geeft_wat_open_staat(app):
    client = app[0](ANNA)
    lijst = maak(client, "Klussen")
    client.post(f"/lists/{lijst}/items", json={"title": "Lamp", "dueDate": D})
    client.post(f"/lists/{lijst}/items", json={"title": "Deur", "done": True})
    with als(A, ANNA):
        [klussen] = lijstjes()["lijstjes"]
        assert klussen["aantal_open"] == 1
        assert klussen["taken"] == [{"wat": "Lamp", "voor": "2026-12-31", "notitie": None, "afgerond_op": None, "stappen": []}]
        assert len(lijstjes(ook_afgerond=True)["lijstjes"][0]["taken"]) == 2


def test_iedereen_heeft_een_algemene_lijst_die_blijft(app):
    client = app[0](ANNA)
    with als(A, ANNA):
        zorg_voor_algemene_lijst()
    maak(client, "Bestuur")
    with als(A, ANNA):
        zorg_voor_algemene_lijst()  # bij elke start opnieuw
    algemeen, bestuur = client.get("/lists").json()
    assert (algemeen["name"], algemeen["main"], bestuur["main"]) == ("Algemeen", True, False)
    assert client.delete(f"/lists/{algemeen['_id']}").status_code == 409


def test_melding_voor_vandaag_en_te_laat(app):
    wordt, _, _ = app
    client = wordt(ANNA)
    bestuur, prive = maak(client, "Bestuur"), maak(client, "Prive")
    dag = date(2026, 12, 31)
    with als(A, ANNA):
        assert melding(dag) is None
    client.post(f"/lists/{bestuur}/items", json={"title": "Notulen", "dueDate": D})
    client.post(f"/lists/{bestuur}/items", json={"title": "Af", "dueDate": D, "done": True})
    client.post(f"/lists/{bestuur}/items", json={"title": "Morgen", "dueDate": "2027-01-01T00:00:00Z"})
    client.post(f"/lists/{bestuur}/items", json={"title": "Zonder datum"})
    with als(A, ANNA):
        assert melding(dag).bericht == {"titel": "Vandaag: Notulen", "tekst": "Bestuur", "url": f"/lijstjes/{bestuur}", "tag": "lijstjes"}
    client.post(f"/lists/{prive}/items", json={"title": "Bellen", "dueDate": "2026-12-30T00:00:00Z"})
    client.put(f"/lists/{bestuur}/shared", json={"shared": True})
    with als(A, ANNA):
        samen = melding(dag)
        assert (samen.aantal, samen.bericht["titel"], samen.bericht["tekst"], samen.bericht["url"]) == (
            2, "2 taken op je lijstjes, 1 te laat", "Bellen, Notulen", "/lijstjes")
    with als(A, CARLA):  # alleen wat gedeeld is
        assert melding(dag).bericht["titel"] == "Vandaag: Notulen"
    with als(B, BRAM):
        assert melding(dag) is None


def test_stappen_in_een_taak(app):
    wordt, db, _ = app
    client = wordt(ANNA)
    lijst = maak(client, "Bestuur", "Oud", "Vergadering")
    db["todo_lists"].update_one({}, {"$unset": {"items.1.steps": ""}})  # van voor er stappen waren
    taak = client.get("/lists").json()[0]["items"][1]
    assert taak["steps"] == []
    pad = f"/lists/{lijst}/items/{taak['id']}/steps"
    for stap in ("Zaal", "Agenda", "Koffie"):
        client.post(pad, json={"title": stap})
    stappen = client.get("/lists").json()[0]["items"][1]["steps"]
    na = client.patch(f"{pad}/{stappen[1]['id']}", json={"done": True}).json()
    assert [(s["title"], s["done"]) for s in na["items"][1]["steps"]] == [("Zaal", False), ("Agenda", True), ("Koffie", False)]
    assert (na["items"][0]["steps"], na["items"][1]["doneAt"]) == ([], None)
    na = client.delete(f"{pad}/{stappen[0]['id']}").json()
    assert [s["title"] for s in na["items"][1]["steps"]] == ["Agenda", "Koffie"]
    assert client.patch(f"{pad}/{stappen[0]['id']}", json={"done": True}).status_code == 404
    assert client.patch(f"/lists/{lijst}/items/{na['items'][0]['id']}/steps/{stappen[1]['id']}", json={"done": False}).status_code == 404


def test_taak_met_stappen_terugzetten(app):
    client = app[0](ANNA)
    lijst = maak(client)
    na = client.post(f"/lists/{lijst}/items", json={"title": "Taart", "steps": [{"title": "Meel", "done": True}, {"title": "Ei"}]}).json()
    assert [(s["title"], s["done"]) for s in na["items"][0]["steps"]] == [("Meel", True), ("Ei", False)]


def test_sortering_onthouden(app):
    client = app[0](ANNA)
    lijst = maak(client, "Bestuur", "Zaal", "Agenda")
    assert client.get("/lists").json()[0]["sort"] == "newest"
    na = client.patch(f"/lists/{lijst}", json={"sort": "alphabet"}).json()
    assert (na["name"], na["sort"], titels(na)) == ("Bestuur", "alphabet", ["Zaal", "Agenda"])
    assert client.patch(f"/lists/{lijst}", json={"name": "Vereniging"}).json()["sort"] == "alphabet"
    for fout in ({}, {"sort": "kleur"}, {"sort": None}):
        assert client.patch(f"/lists/{lijst}", json=fout).status_code == 422
