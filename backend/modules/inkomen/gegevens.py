"""De verzamelingen van Inkomen."""
from bson import ObjectId

from kern.bestanden import Bijlagen
from kern.boekingen import Boekingen
from kern.database import db, documenten
from kern.huishouden import EigenVerzameling

jobs_col = EigenVerzameling(db["jobs"], persoonlijk=True)              # loondienst: contracten per ingangsdatum en bonussen
arbeidscontracten = Bijlagen("job", documenten)                          # hoogstens één per contract (part = het id van dat contract)
businesses_col = EigenVerzameling(db["businesses"], persoonlijk=True)  # eigen onderneming (ZZP)
zzp_boekingen = Boekingen("business")                                   # de ontvangsten en kosten daarvan, op datum

JOBS_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["employer", "terms"],
        "properties": {
            "employer": {"bsonType": "string", "minLength": 1},
            "startDate": {"bsonType": ["date", "null"]},
            "notes": {"bsonType": ["string", "null"]},
            "terms": {
                "bsonType": "array",
                "minItems": 1,
                "items": {
                    "bsonType": "object",
                    "required": ["id", "since", "salary", "per"],
                    "properties": {
                        "since": {"bsonType": "date"},
                        "until": {"bsonType": ["date", "null"]},
                        "salary": {"bsonType": ["int", "long"], "minimum": 0},
                        "per": {"enum": ["month", "4weeks"]},
                    },
                },
            },
            "bonuses": {"bsonType": "array"},
        },
    }
}

BUSINESSES_SCHEMA = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["name", "entries"],
        "properties": {
            "name": {"bsonType": "string", "minLength": 1},
            "form": {"enum": ["enterprise", "other"]},
            "kvk": {"bsonType": ["string", "null"]},
            "kor": {"bsonType": "bool"},
            "notes": {"bsonType": ["string", "null"]},
            "entries": {"bsonType": "array"},  # verplicht in het oude schema, zie docs/modules.md; niets leest het
        },
    }
}

SCHEMAS = {"jobs": JOBS_SCHEMA, "businesses": BUSINESSES_SCHEMA}


RICHTING = {"revenue": "in", "cost": "out"}
SOORT = {richting: soort for soort, richting in RICHTING.items()}


def als_boeking(entry: dict) -> dict:
    """Van zoals de app het stuurt naar zoals het bewaard wordt."""
    return {"date": entry["date"], "direction": RICHTING[entry["kind"]], "amount": entry["amount"], "description": entry.get("description")}


def met_boekingen(bedrijven: list[dict]) -> list[dict]:
    """Bij elke onderneming de ontvangsten en kosten (entries), nieuwste eerst."""
    per_bedrijf = zzp_boekingen.van(*(b["_id"] for b in bedrijven))
    return [
        {**b, "entries": [
            {"id": str(t["_id"]), "kind": SOORT[t["direction"]], "date": t["date"], "amount": t["amount"], "description": t.get("description")}
            for t in per_bedrijf[b["_id"]]
        ]}
        for b in bedrijven
    ]


def klaarzetten() -> None:
    """Geen indexen: het zijn er maar een paar."""
    arbeidscontracten.neem_over(
        (baan["_id"], {**contract["document"], "part": contract["id"]})
        for baan in jobs_col.ruw.find({"terms.document.fileId": {"$exists": True}}, {"terms": 1})
        for contract in baan["terms"] if contract.get("document")
    )


def beginwaarden() -> None:
    """Ontvangsten en kosten stonden eerst in de onderneming zelf. Bij elke start: movedEntries onthoudt wat al over
    is, zodat ook meekomt wat de vorige versie van de app tijdens een update nog bewaart, en wat je verwijdert wegblijft."""
    for bedrijf in list(businesses_col.find({"entries.0": {"$exists": True}}, {"entries": 1, "movedEntries": 1})):
        al = bedrijf.get("movedEntries") or []
        if nieuw := [e for e in bedrijf["entries"] if e not in al]:
            zzp_boekingen.neem_over(bedrijf["_id"], [(ObjectId(e["id"]), als_boeking(e)) for e in nieuw])
            businesses_col.update_one({"_id": bedrijf["_id"]}, {"$set": {"movedEntries": bedrijf["entries"]}})
