"""Een back-up maken en terugzetten: wat eruit komt is precies wat erin ging."""
import io
import json
import zipfile
from datetime import datetime, timezone

import mongomock
import pytest
from bson import Int64, ObjectId

import terugzetten
from kern import backup


@pytest.fixture
def vol():
    db = mongomock.MongoClient(tz_aware=True)["onderhoud"]
    apparaat = ObjectId()
    db["assets"].insert_one({"_id": apparaat, "name": "CV-ketel", "specs": {"vermogen": "24 kW"}, "archivedAt": None})
    db["logs"].insert_many([
        {"assetId": apparaat, "doneAt": datetime(2026, 3, i + 1, tzinfo=timezone.utc), "cost": Int64(12345)} for i in range(5)
    ])
    db["documenten.files"].insert_one({"_id": 1, "length": 3_000_000})
    db["documenten.chunks"].insert_many([{"files_id": 1, "n": n, "data": bytes([n]) * 1_000_000} for n in range(3)])
    return db


def leeg():
    return mongomock.MongoClient(tz_aware=True)["onderhoud"]


def zip_van(db) -> bytes:
    return b"".join(backup.maak(db))


def inhoud(db) -> dict:
    return {naam: sorted(db[naam].find(), key=lambda d: str(d["_id"])) for naam in backup.verzamelingen(db)}


def test_terugzetten_geeft_precies_hetzelfde(vol):
    nieuw = leeg()
    aantallen = backup.zet_terug(nieuw, io.BytesIO(zip_van(vol)))
    assert aantallen == {"assets": 1, "documenten.chunks": 3, "documenten.files": 1, "logs": 5}
    assert inhoud(nieuw) == inhoud(vol)


def test_grote_back_up_komt_in_stukjes(vol):
    assert len(list(backup.maak(vol))) >= 2


def test_terugzetten_vervangt_wat_er_stond(vol):
    nieuw = leeg()
    nieuw["assets"].insert_one({"name": "Oud"})
    nieuw["alleen_hier"].insert_one({"x": 1})
    backup.zet_terug(nieuw, io.BytesIO(zip_van(vol)))
    assert inhoud(nieuw) == inhoud(vol)


def test_afgebroken_download_wordt_geweigerd_en_verandert_niets(vol):
    data = zip_van(vol)
    nieuw = leeg()
    nieuw["assets"].insert_one({"name": "Blijft"})
    with pytest.raises(backup.BackupFout):
        backup.zet_terug(nieuw, io.BytesIO(data[: len(data) // 2]))
    assert nieuw["assets"].find_one()["name"] == "Blijft"


def test_ontbrekend_gegeven_wordt_opgemerkt(vol):
    kapot = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(zip_van(vol))) as oud, zipfile.ZipFile(kapot, "w") as nieuw:
        for naam in oud.namelist():
            data = oud.read(naam)
            if naam == backup.OVERZICHT:
                overzicht = json.loads(data)
                overzicht["aantallen"]["logs"] = 6
                data = json.dumps(overzicht)
            nieuw.writestr(naam, data)
    with pytest.raises(backup.BackupFout, match="logs"):
        backup.controleer(kapot)


def test_script_verandert_niets_zonder_vervang(vol, tmp_path):
    (tmp_path / "b.zip").write_bytes(zip_van(vol))
    nieuw = leeg()
    assert terugzetten.main([str(tmp_path / "b.zip")], db=nieuw) == 0
    assert nieuw.list_collection_names() == []


def test_script_bewaart_eerst_wat_er_stond(vol, tmp_path):
    (tmp_path / "b.zip").write_bytes(zip_van(vol))
    nieuw = leeg()
    nieuw["assets"].insert_one({"name": "Oud"})
    assert terugzetten.main([str(tmp_path / "b.zip"), "--vervang"], db=nieuw) == 0
    assert inhoud(nieuw) == inhoud(vol)

    vorige = next(tmp_path.glob("voor-terugzetten-*.zip"))
    hersteld = leeg()
    backup.zet_terug(hersteld, vorige)
    assert hersteld["assets"].find_one()["name"] == "Oud"


def test_script_met_verkeerd_bestand(tmp_path):
    (tmp_path / "foto.zip").write_bytes(b"geen zip")
    assert terugzetten.main([str(tmp_path / "foto.zip"), "--vervang"], db=leeg()) == 1
