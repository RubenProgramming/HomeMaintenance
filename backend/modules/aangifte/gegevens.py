"""De verzameling van Aangifte: stukken voor de belastingaangifte, per jaar."""
from pymongo.errors import DuplicateKeyError

from kern import instellingen
from kern.bestanden import Bijlagen
from kern.database import db, documenten
from kern.huishouden import EigenVerzameling
from kern.verstuurd import onthoud

tax_items_col = EigenVerzameling(db["tax_items"], persoonlijk=True)
stukken = Bijlagen("tax_item", documenten)  # jaaropgaven, kwitanties: meerdere per post

TAX_ITEMS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["year", "kind", "title", "status", "documents"],
        "properties": {
            "year": {"bsonType": ["int", "long"], "minimum": 2000},
            "kind": {"enum": ["income", "pension", "gift", "care", "home", "bank", "other"]},
            "title": {"bsonType": "string", "minLength": 1},
            "counterparty": {"bsonType": ["string", "null"]},
            "amount": {"bsonType": ["int", "long", "null"], "minimum": 0},
            "date": {"bsonType": ["date", "null"]},
            "status": {"enum": ["expected", "received", "skipped"]},
            "recurring": {"bsonType": "bool"},
            "periodic": {"bsonType": "bool"},
            "notes": {"bsonType": ["string", "null"]},
            "documents": {"bsonType": "array"},  # verplicht in het oude schema, zie docs/modules.md; niets leest het
            "previousId": {"bsonType": ["objectId", "null"]},
            "source": {
                "bsonType": ["object", "null"],
                "required": ["type", "id"],
                "properties": {"type": {"bsonType": "string"}, "id": {"bsonType": "objectId"}},
            },
            "linked": {"bsonType": "bool"},
            "calculatedAmount": {"bsonType": ["int", "long", "null"]},
            "amountOverride": {"bsonType": "bool"},
            "calculatedBusiness": {"bsonType": ["object", "null"]},
            "asset": {"enum": ["bank", "investment", "other", "debt", None]},
            "box3": {"bsonType": ["object", "null"]},
            "gift": {"bsonType": ["object", "null"]},
            "income": {"enum": ["salary", "business", None]},
            "wage": {"bsonType": ["object", "null"]},
            "business": {"bsonType": ["object", "null"]},
        },
    }
}

SCHEMAS = {"tax_items": TAX_ITEMS_SCHEMA}


def met_documenten(posten: list[dict]) -> list[dict]:
    """Bij elke post de documenten erbij. (Van vóór `files` kan er nog een oud lijstje in de post zelf staan.)"""
    per_post = stukken.van(*(p["_id"] for p in posten))
    return [{**p, "documents": per_post[p["_id"]]} for p in posten]


def bron(soort: str, van) -> dict:
    """Zoekvraag: de posten van dit contract, deze rekening, ... Ook goed met {"$in": [...]}."""
    return {"source.type": soort, "source.id": van}


def bron_id(post: dict, soort: str):
    """Het _id van het contract (de rekening, ...) waar de post van is, of None als hij daar niet van is."""
    source = post.get("source") or {}
    return source.get("id") if source.get("type") == soort else None


def meldingsleutel(sleutel: str) -> str:
    return f"aangifte:{sleutel}"


# Waar source.id eerst stond. In de antwoorden aan de app heten ze nog zo (modellen.py).
VELD_PER_BRON = {"contract": "contractId", "job": "jobId", "business": "businessId", "account": "accountId"}


def _een_bron() -> None:
    """Van vier velden naar één source, en sourceId heet nu previousId. Mag vaker."""
    for post in list(tax_items_col.ruw.find({"source": {"$exists": False}})):
        source = next(({"type": s, "id": post[veld]} for s, veld in VELD_PER_BRON.items() if post.get(veld)), None)
        zet = {"source": source, "previousId": post.get("sourceId")}
        try:
            tax_items_col.ruw.update_one({"_id": post["_id"]}, {"$set": zet})
        except DuplicateKeyError:
            # Tijdens een update zette de vorige versie van de app hem ook nog klaar: dan staat hij er dubbel
            if post.get("notes") or post.get("amountOverride") or stukken.col.ruw.find_one({"owner.id": post["_id"]}):
                tax_items_col.ruw.update_one({"_id": post["_id"]}, {"$set": {"source": None, "previousId": None}})
            else:
                tax_items_col.ruw.delete_one({"_id": post["_id"]})


def klaarzetten() -> None:
    stukken.neem_over(
        (post["_id"], document) for post in tax_items_col.ruw.find({"documents.0": {"$exists": True}}, {"documents": 1})
        for document in post["documents"]
    )
    tax_items_col.ruw.create_index([("year", 1), ("kind", 1)])
    _een_bron()
    # Per jaar hoogstens één post per bron, en één die van vorig jaar komt, ook als twee verzoeken tegelijk komen
    for velden, kijk in ((("source.type", "source.id"), "source.id"), (("previousId",), "previousId")):
        tax_items_col.ruw.create_index(
            [("year", 1), *((v, 1) for v in velden)], unique=True, partialFilterExpression={kijk: {"$type": "objectId"}}
        )


def beginwaarden() -> None:
    # Verstuurde herinneringen stonden eerst bij de instellingen
    onthoud(meldingsleutel(s) for s in instellingen.lees("belasting").get("notified", []))
