"""Loondienst en eigen onderneming, als post voor Aangifte."""
from kern.module import Bron, Post
from modules.inkomen.gegevens import businesses_col, jobs_col, met_boekingen
from modules.inkomen.regels import jaaroverzicht, zzp_jaar


def banen(jaar: int) -> list[Post]:
    """Voor elke loondienst waar je dat jaar loon van krijgt één jaaropgave."""
    uit = []
    for baan in jobs_col.find():
        loon = jaaroverzicht(baan, jaar)
        uit.append(Post(
            baan["_id"], {"kind": "income", "income": "salary", "title": "Jaaropgave", "counterparty": baan["employer"]},
            klaarzetten=loon["gross"] > 0 and jaar not in (baan.get("taxSkip") or []),
            verwacht=loon["taxable"], herken=baan["employer"],
        ))
    return uit


def bedrijven(jaar: int) -> list[Post]:
    """De opgetelde ontvangsten en kosten van elke eigen onderneming."""
    uit = []
    for bedrijf in met_boekingen(list(businesses_col.find())):
        cijfers = zzp_jaar(bedrijf, jaar)
        uit.append(Post(
            bedrijf["_id"], {"kind": "income", "income": "business", "title": "Eigen onderneming"},
            {"counterparty": bedrijf["name"],
             "business": {"form": bedrijf.get("form", "other"), "kvk": bedrijf.get("kvk"), "kor": bool(bedrijf.get("kor"))}},
            klaarzetten=bool(cijfers["count"]) and jaar not in (bedrijf.get("taxSkip") or []),
            cijfers={"revenue": cijfers["revenue"], "costs": cijfers["costs"]} if cijfers["count"] else None,
            herken=bedrijf["name"],
        ))
    return uit


def baan_post_weg(baan_id, jaar: int) -> None:
    """Alleen dat jaar niet: volgend jaar hoort hij er gewoon weer."""
    jobs_col.update_one({"_id": baan_id}, {"$addToSet": {"taxSkip": jaar}})


def bedrijf_post_weg(bedrijf_id, jaar: int) -> None:
    businesses_col.update_one({"_id": bedrijf_id}, {"$addToSet": {"taxSkip": jaar}})


JOB = Bron("job", banen, baan_post_weg)
BUSINESS = Bron("business", bedrijven, bedrijf_post_weg)
