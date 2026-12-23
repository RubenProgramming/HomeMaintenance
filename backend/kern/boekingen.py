"""Boekingen: geld dat op een dag binnenkwam of wegging (verzameling transactions).

    date, amount           de dag, en het bedrag in centen (altijd positief)
    direction              "in" of "out"
    owner {type, id}       waar het bij hoort, zoals {"type": "business", "id": ...}
    accountId              van of naar welke rekening, als dat bekend is
    origin, externalId     waar het vandaan komt. "manual" = zelf ingevuld. Haalt een koppeling (bank, boekhouding)
                           ze op, dan zorgen origin en externalId samen dat dezelfde boeking er maar één keer in komt

Zo is er één lijst van alle boekingen, en hoeft een module alleen een Boekingen aan te maken.
"""
from collections.abc import Iterable

from bson import ObjectId

from kern.database import db
from kern.huishouden import VELD, EigenVerzameling

TRANSACTIONS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["date", "direction", "amount", "owner", "origin"],
        "properties": {
            "date": {"bsonType": "date"},
            "direction": {"enum": ["in", "out"]},
            "amount": {"bsonType": ["int", "long"], "minimum": 1},
            "description": {"bsonType": ["string", "null"]},
            "owner": {
                "bsonType": "object",
                "required": ["type", "id"],
                "properties": {"type": {"bsonType": "string"}, "id": {"bsonType": "objectId"}},
            },
            "accountId": {"bsonType": ["objectId", "null"]},
            "origin": {"bsonType": "string"},
            "externalId": {"bsonType": ["string", "null"]},
        },
    }
}

transactions_col = EigenVerzameling(db["transactions"], persoonlijk=True)


def klaarzetten() -> None:
    transactions_col.ruw.create_index([("owner.id", 1), ("date", 1)])
    transactions_col.ruw.create_index(VELD)
    transactions_col.ruw.create_index(
        [(VELD, 1), ("origin", 1), ("externalId", 1)], unique=True, partialFilterExpression={"externalId": {"$type": "string"}}
    )


class Boekingen:
    """De boekingen bij één soort ding, zoals de ontvangsten en kosten van een eigen onderneming."""

    def __init__(self, soort: str):
        self.soort = soort
        self.col = transactions_col

    def _zoek(self, *ids: ObjectId) -> dict:
        return {"owner.type": self.soort, "owner.id": {"$in": list(ids)}}

    def van(self, *ids: ObjectId) -> dict[ObjectId, list[dict]]:
        """Per ding de boekingen, nieuwste eerst."""
        uit = {i: [] for i in ids}
        if ids:
            for boeking in self.col.find(self._zoek(*ids)).sort([("date", -1), ("_id", -1)]):
                uit[boeking["owner"]["id"]].append(boeking)
        return uit

    def voeg_toe(self, van: ObjectId, **velden) -> ObjectId:
        """velden: date, direction, amount, description."""
        return self.col.insert_one({**self._nieuw(van), **velden}).inserted_id

    def wijzig(self, van: ObjectId, boeking_id: ObjectId, **velden) -> bool:
        return bool(self.col.update_one({**self._zoek(van), "_id": boeking_id}, {"$set": velden}).matched_count)

    def weg(self, van: ObjectId, boeking_id: ObjectId) -> None:
        """Eén boeking weggooien; al weg is ook goed."""
        self.col.delete_one({**self._zoek(van), "_id": boeking_id})

    def alles_weg(self, van: ObjectId) -> None:
        self.col.delete_many(self._zoek(van))

    def neem_over(self, van: ObjectId, oud: Iterable[tuple[ObjectId, dict]]) -> None:
        """Bij het opstarten: boekingen die nog in het ding zelf stonden, als (id, velden)."""
        for boeking_id, velden in oud:
            self.col.update_one({"_id": boeking_id}, {"$set": {**self._nieuw(van), **velden}}, upsert=True)

    def _nieuw(self, van: ObjectId) -> dict:
        return {"owner": {"type": self.soort, "id": van}, "accountId": None, "origin": "manual", "externalId": None}
