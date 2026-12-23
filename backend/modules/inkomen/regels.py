"""Rekenregels voor inkomen: verwacht jaarloon, vakantiegeld en een schatting van het netto bij
loondienst, en omzet, kosten en winst van een eigen onderneming (ZZP).

Zonder FastAPI of database, zodat ze los te testen zijn. Bedragen in centen.

Een baan (jobs) heeft één of meer contracten (terms), elk met een ingangsdatum. Op een dag geldt
het laatst ingegane contract. Alles telt in het jaar waarin het betaald wordt: zo rekent de
Belastingdienst ook, en zo staat het op de jaaropgave.
"""
from calendar import monthrange
from datetime import date

from kern.datum import als_dag

# Hoeveel loonperiodes er per maand zijn (per 4 weken = 13 keer per jaar)
PERIODES_PER_MAAND = {"month": 1, "4weeks": 13 / 12}


def _contracten(baan: dict) -> list[dict]:
    """Contracten met kalenderdagen, oudste eerst. Al langer in dienst dan het oudste contract dat
    in de app staat? Dan rekenen we voor de tijd ervoor met dat oudste contract: anders zou het
    vakantiegeld van het eerste jaar te laag uitkomen."""
    lijst = sorted(
        ({**t, "van": als_dag(t["since"]), "tot": als_dag(t.get("until"))} for t in baan["terms"]),
        key=lambda t: t["van"],
    )
    begin = als_dag(baan.get("startDate"))
    if lijst and begin and begin < lijst[0]["van"]:
        lijst[0]["van"] = begin
    return lijst


def _geldend(contracten: list[dict], dag: date) -> dict | None:
    """Het laatst ingegane contract, tenzij dat al is afgelopen."""
    ingegaan = [t for t in contracten if t["van"] <= dag]
    if not ingegaan or (ingegaan[-1]["tot"] and ingegaan[-1]["tot"] < dag):
        return None
    return ingegaan[-1]


def huidig_contract(baan: dict, op: date) -> dict | None:
    """Het contract dat nu geldt. Geldt er geen: het eerstvolgende, of anders het laatste."""
    contracten = _contracten(baan)
    gevonden = _geldend(contracten, op) or next((t for t in contracten if t["van"] > op), contracten[-1])
    return next(t for t in baan["terms"] if t["id"] == gevonden["id"])


def uit_dienst(baan: dict) -> date | None:
    """Laatste werkdag: de einddatum van het laatste contract. None = loopt door."""
    return _contracten(baan)[-1]["tot"]


def jaaroverzicht(baan: dict, jaar: int) -> dict:
    """Wat je dit jaar bij deze baan verwacht te verdienen, met per maand wat er betaald wordt.

    - loon per dag naar rato: begint of verandert een contract halverwege de maand, dan telt
      elk contract voor zijn eigen dagen
    - vakantiegeld bouw je op en krijg je in de vakantiegeldmaand (over de 12 maanden ervoor),
      of elke maand bij het loon. Bij uit dienst komt wat er nog staat in de laatste maand.
    - eindejaarsuitkering of 13e maand: percentage van het loon van dat jaar, in december of
      in de laatste maand
    - fiscaal loon = bruto min je eigen pensioenpremie
    """
    contracten = _contracten(baan)
    laatste = contracten[-1]["tot"]
    vakantiepot = eindejaarspot = pensioen = 0.0
    maanden = []
    # Twee jaar eerder beginnen: de vakantiegeldpot is dan minstens één keer uitbetaald
    for j in range(jaar - 2, jaar + 1):
        eindejaarspot = 0.0
        for m in range(1, 13):
            dagen = monthrange(j, m)[1]
            geld = [_geldend(contracten, date(j, m, d)) for d in range(1, dagen + 1)]
            actief = [t for t in geld if t]
            loon = vakantie = eindejaar = 0.0
            if actief and actief[-1].get("holidayMonth") == m:
                vakantie, vakantiepot = vakantiepot, 0.0
            for t in actief:
                deel = PERIODES_PER_MAAND[t["per"]] / dagen
                dagloon = t["salary"] * deel
                loon += dagloon
                opbouw = dagloon * t["holidayPct"] / 100
                if t.get("holidayMonth"):
                    vakantiepot += opbouw
                else:
                    vakantie += opbouw
                eindejaarspot += dagloon * t["yearEndPct"] / 100
                if j == jaar:
                    pensioen += t["pension"] * deel
            weg = laatste is not None and (laatste.year, laatste.month) == (j, m)
            if weg:
                vakantie, vakantiepot = vakantie + vakantiepot, 0.0
            if weg or m == 12:
                eindejaar, eindejaarspot = eindejaarspot, 0.0
            if j == jaar:
                bonus = sum(
                    b["amount"] for b in baan.get("bonuses") or []
                    if (als_dag(b["date"]).year, als_dag(b["date"]).month) == (j, m)
                )
                maanden.append({"month": m, "salary": loon, "holiday": vakantie, "yearEnd": eindejaar, "bonus": bonus})

    # Per soort het hele jaar optellen en dan pas afronden; het totaal is de som van wat je ziet
    totaal = {soort: round(sum(m[soort] for m in maanden)) for soort in ("salary", "holiday", "yearEnd", "bonus")}
    bruto = sum(totaal.values())
    premie = min(round(pensioen), bruto)
    return {
        **totaal,
        "gross": bruto,
        "pension": premie,
        "taxable": bruto - premie,
        "months": [{k: v if k == "month" else round(v) for k, v in m.items()} for m in maanden],
    }


# ---------- Schatting netto ----------
# Tarieven van belastingdienst.nl (box 1, algemene heffingskorting, arbeidskorting), jonger dan de
# AOW-leeftijd. In euro's. Elk jaar een blok erbij; zonder blok toont de app geen netto.
# - schijven: (tot en met, percentage)
# - algemeen: maximum, vanaf welk inkomen hij daalt, met welk percentage
# - arbeid: (boven, bedrag, percentage over het deel erboven)
TARIEVEN = {
    2026: {
        "schijven": [(38_883, 35.75), (78_426, 37.56), (None, 49.50)],
        "algemeen": (3_115, 29_736, 6.398),
        "arbeid": [(0, 0, 8.324), (11_965, 996, 31.009), (25_845, 5_300, 1.950), (45_592, 5_685, -6.510)],
    },
    2027: {
        "schijven": [(39_337, 35.84), (80_819, 38.02), (None, 49.50)],
        "algemeen": (3_164, 30_910, 6.340),
        "arbeid": [(0, 0, 8.273), (12_438, 1_029, 30.297), (26_865, 5_400, 1.869), (47_784, 5_791, -6.510)],
    },
}


def belasting(fiscaal: int, jaar: int) -> int | None:
    """Loonheffing over een heel jaar (centen), met de algemene heffingskorting en arbeidskorting.
    Alsof loon je enige inkomen is. None als we de tarieven van dat jaar niet hebben."""
    tarief = TARIEVEN.get(jaar)
    if not tarief:
        return None
    inkomen = fiscaal / 100
    heffing = 0.0
    onder = 0
    for boven, procent in tarief["schijven"]:
        heffing += max(min(inkomen, boven or inkomen) - onder, 0) * procent / 100
        onder = boven
    maximum, vanaf, afbouw = tarief["algemeen"]
    algemeen = max(maximum - max(inkomen - vanaf, 0) * afbouw / 100, 0)
    grens, bedrag, procent = [r for r in tarief["arbeid"] if r[0] <= inkomen][-1]
    arbeid = max(bedrag + (inkomen - grens) * procent / 100, 0)
    return round(max(heffing - algemeen - arbeid, 0) * 100)


def netto(totaal: dict, jaar: int) -> dict | None:
    """Schatting van wat je overhoudt, in het jaar en van het vakantiegeld apart. Het vakantiegeld
    komt boven op je loon, dus daar gaat meer belasting af: het verschil met en zonder."""
    heffing = belasting(totaal["taxable"], jaar)
    if heffing is None:
        return None
    zonder = belasting(max(totaal["taxable"] - totaal["holiday"], 0), jaar)
    return {
        "tax": heffing,
        "year": totaal["taxable"] - heffing,
        "holiday": totaal["holiday"] - (heffing - zonder),
    }


def per_maand(banen: list[dict], op: date) -> dict:
    """Wat er nu elke maand binnenkomt: het loon van de contracten die op deze dag gelden, met het
    vakantiegeld alleen als dat elke maand wordt uitbetaald. Netto = de belasting over twaalf zulke
    maanden, gedeeld door twaalf (zo rekent een werkgever ook)."""
    bruto = pensioen = 0.0
    for baan in banen:
        t = _geldend(_contracten(baan), op)
        if not t:
            continue
        periodes = PERIODES_PER_MAAND[t["per"]]
        loon = t["salary"] * periodes
        bruto += loon if t.get("holidayMonth") else loon * (1 + t["holidayPct"] / 100)
        pensioen += t["pension"] * periodes
    fiscaal = max(bruto - pensioen, 0)
    heffing = belasting(round(fiscaal * 12), op.year)
    return {"gross": round(bruto), "net": None if heffing is None else round(fiscaal - heffing / 12)}


def tel_op(overzichten: list[dict]) -> dict:
    return {k: sum(o[k] for o in overzichten) for k in ("salary", "holiday", "yearEnd", "bonus", "gross", "pension", "taxable")}


def samen(per_persoon: list[dict | None]) -> dict | None:
    """Bedragen van meer personen bij elkaar. Is er één niet bekend, dan is het totaal dat ook niet."""
    if not per_persoon or None in per_persoon:
        return None
    return {k: None if any(p[k] is None for p in per_persoon) else sum(p[k] for p in per_persoon) for k in per_persoon[0]}


# ---------- Eigen onderneming (ZZP) ----------

def zzp_jaar(bedrijf: dict, jaar: int) -> dict:
    """Omzet, kosten en winst van een onderneming in één jaar, uit de losse ontvangsten en kosten.
    De winst is negatief bij verlies. count = hoeveel bedragen er dat jaar in staan."""
    boekingen = [b for b in bedrijf.get("entries") or [] if als_dag(b["date"]).year == jaar]
    omzet, kosten = (sum(b["amount"] for b in boekingen if b["kind"] == soort) for soort in ("revenue", "cost"))
    return {"revenue": omzet, "costs": kosten, "profit": omzet - kosten, "count": len(boekingen)}
