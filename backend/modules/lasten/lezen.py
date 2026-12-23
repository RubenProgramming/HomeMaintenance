"""Wat je over Vaste lasten kunt vragen."""
from kern.lezen import datum, euro
from kern.module import Leesfunctie
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import lopend_filter, verrijk

SOORTEN = {"contract": "contract", "insurance": "verzekering", "subscription": "abonnement"}


def vaste_lasten(categorie: str | None = None) -> dict:
    contracten = [verrijk(c) for c in contracts_col.find(lopend_filter()).sort("name", 1)]
    if categorie:
        contracten = [c for c in contracten if (c.get("category") or "").lower() == categorie.strip().lower()]
    return {
        "per_maand": euro(sum(c["monthly"] for c in contracten)),
        "contracten": [
            {"id": str(c["_id"]), "naam": c["name"], "soort": SOORTEN[c["kind"]], "categorie": c.get("category"),
             "aanbieder": c.get("provider"), "per_maand": euro(c["monthly"]),
             "loopt_tot": datum(c["nextEnd"]), "opzeggen_voor": datum(c["cancelBy"])}
            for c in contracten
        ],
    }


LEESFUNCTIES = [
    Leesfunctie(
        "vaste_lasten",
        "Lopende contracten, verzekeringen en abonnementen: wat ze per maand kosten, het totaal, en wanneer je "
        "uiterlijk moet opzeggen. Met categorie (zoals Verzekeringen) alleen die categorie.",
        vaste_lasten,
    ),
]
