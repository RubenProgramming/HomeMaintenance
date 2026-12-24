"""Toeslagen in één jaar: je situatie bij elkaar zoeken, uitrekenen, en in gewone taal zeggen waarom.

Hier vul je niets in. Loon en winst komen van Inkomen, vermogen van Vermogen, je partner en woning van Mijn situatie,
en wie er in huis zijn van de kern.
"""
from datetime import date, datetime, timezone

from kern import adviezen, jaarregels
from kern.datum import als_dag, vandaag
from kern.personen import wie_er_zijn
from modules.inkomen.jaar import inkomen_in
from modules.situatie.profiel import heeft_toeslagpartner, mijn_situatie
from modules.toeslagen import regels
from modules.toeslagen.gegevens import benefits_col, zet
from modules.toeslagen.regels import Situatie, Uitkomst
from modules.vermogen.op_datum import box3_op_1_januari

MODULE = "toeslagen"
# Hier rekent de Belastingdienst het precies uit
PROEFBEREKENING = "https://www.belastingdienst.nl/wps/wcm/connect/nl/toeslagen/content/hulpmiddel-proefberekening-toeslagen"
SOORTEN = {
    "zorgtoeslag": "Zorgtoeslag", "huurtoeslag": "Huurtoeslag", "kindgebonden_budget": "Kindgebonden budget",
    "kinderopvangtoeslag": "Kinderopvangtoeslag",
}
BEREKEND = tuple(regels.REKEN)
# Alleen wat we nagekeken hebben: tot en met welke dag je over dat jaar nog kunt aanvragen
AANVRAGEN_TOT = {2026: datetime(2027, 12, 31, tzinfo=timezone.utc)}
VERSCHIL = 1_000  # vanaf € 10 per maand melden we dat iets niet meer klopt
MAANDEN = ("januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december")


def _euro(centen: int) -> str:
    return "€ " + f"{round(centen / 100):,}".replace(",", ".")


def jaren() -> list[int]:
    return jaarregels.jaren(BEREKEND)


def standaard_jaar() -> int:
    bekend, nu = jaren(), vandaag().year
    return nu if nu in bekend or not bekend else bekend[0]


def _veld(waarde, uitleg: str | None = None) -> dict:
    return {"value": waarde, "note": uitleg}


def _van_inkomen(jaar: int) -> dict:
    inkomen = inkomen_in(jaar)
    if not inkomen or not inkomen["total"]:
        return _veld(None)  # ook als er voor dit jaar nog niets staat: niets is iets anders dan nul
    if inkomen["profit"] is None:
        return _veld(inkomen["total"], "Je loon zonder je eigen pensioenpremie.")
    if jaar > vandaag().year:
        return _veld(inkomen["total"], "Alleen je loon. De winst van dat jaar is nog niet bekend, dus je krijgt misschien minder.")
    return _veld(inkomen["total"], "Je loon en je winst tot nu toe. Aftrekposten zijn er nog niet af.")


def _van_vermogen(jaar: int) -> dict:
    op = box3_op_1_januari(jaar)
    if not op:
        return _veld(None)
    uitleg = ["Je laatste standen, zonder je eigen huis en pensioen." if op["estimate"] else f"Op 1 januari {jaar}, zonder je eigen huis en pensioen."]
    if op["later"]:
        uitleg.append(f"Van {_en(op['later'])} is die stand niet bekend. Daar rekenen we met de eerste stand erna.")
    if op["missing"]:
        uitleg.append(f"Van {_en(op['missing'])} is geen stand bekend. Dat telt dus nog niet mee.")
    return _veld(op["total"], " ".join(uitleg))


def _en(delen: list[str]) -> str:
    return f"{', '.join(delen[:-1])} en {delen[-1]}" if len(delen) > 1 else delen[0]


def _situatie(jaar: int) -> tuple[dict, Situatie, list[str]]:
    """Voor de app, voor de berekening, en van welke kinderen de geboortedatum mist."""
    mijn, mensen = mijn_situatie(), wie_er_zijn()
    velden = {
        "partner": heeft_toeslagpartner(jaar, mensen),
        "income": _van_inkomen(jaar), "partnerIncome": _veld(mijn["partnerIncome"]),
        "assets": _van_vermogen(jaar), "partnerAssets": _veld(mijn["partnerAssets"]),
        "owner": _veld(None if mijn["home"] is None else mijn["home"] == "own"), "rent": _veld(mijn["rent"]),
    }
    ik = next((p for p in mensen if p["me"]), {})
    kinderen = [p for p in mensen if p["kind"] == "child"]
    # Woon je samen, dan is er nog een volwassene, ook als die niet bij wie er in huis wonen staat
    anderen = max(sum(p["kind"] == "adult" and not p["me"] for p in mensen), mijn["relation"] in ("cohabiting", "married"))
    situatie = Situatie(
        jaar=jaar, geboren=als_dag(ik.get("birthDate")), partner=velden["partner"],
        kinderen=tuple(als_dag(k["birthDate"]) for k in kinderen), andere_volwassenen=anderen - bool(velden["partner"]),
        inkomen=velden["income"]["value"], inkomen_partner=velden["partnerIncome"]["value"],
        vermogen=velden["assets"]["value"], vermogen_partner=velden["partnerAssets"]["value"],
        koop=velden["owner"]["value"], huur=velden["rent"]["value"],
    )
    return velden, situatie, [k["name"] for k in kinderen if not k["birthDate"]]


KORT = {
    "income": "Inkomen te hoog", "assets": "Te veel vermogen", "age": "Vanaf 18 jaar", "children": "Geen kinderen",
    "young_children": "Geen jonge kinderen", "owner": "Eigen huis", "rent": "Huur te laag",
}


def _reden(soort: str, uit: Uitkomst, s: Situatie, w: dict, zonder_datum: list[str]) -> str:
    samen = " samen" if s.partner else ""
    if uit.status == "yes":
        maand = regels.vanaf(uit.maanden, vandaag(), s.jaar)
        begin = "Je hebt hier volgens je gegevens recht op."
        nu = vandaag().month if vandaag().year == s.jaar else 1
        if maand > nu:
            return f"{begin} Het begint in {MAANDEN[maand - 1]}."
        if maand < nu:
            return f"{begin} Het liep tot en met {MAANDEN[maand - 1]}."
        return begin
    if uit.status == "missing":
        teksten = {
            "birthDate": "je geboortedatum", "partner": "of je een toeslagpartner hebt", "income": "je inkomen",
            "partnerIncome": "het inkomen van je partner", "assets": "je vermogen", "partnerAssets": "het vermogen van je partner",
            "owner": "of je huurt", "rent": "je kale huur",
            "childBirthDate": f"de geboortedatum van {' en '.join(n or 'je kind' for n in zonder_datum)}",
        }
        delen = [teksten[m] for m in uit.mist]
        return "Om dit uit te rekenen missen we nog " + _en(delen) + "."
    return {
        "income": lambda: f"Je{' gezamenlijke' if samen else ''} inkomen is te hoog. In jouw situatie krijg je iets tot ongeveer {_euro(regels.inkomensgrens(soort, s, w))} per jaar{samen}.",
        "assets": lambda: f"Je hebt{samen} te veel vermogen. De grens is {_euro(w['maxAssets']['partner' if s.partner is not False else 'single'])} op 1 januari.",
        "age": lambda: "Dit kan pas als je 18 bent.",
        "children": lambda: "Dit is er voor kinderen onder de 18. Die staan er dit jaar niet bij wie er in huis wonen.",
        "young_children": lambda: "Dit is er voor kinderen die naar de opvang gaan, tot ze naar de middelbare school gaan.",
        "owner": lambda: "Je hebt een eigen huis. Dit is er alleen als je huurt.",
        "rent": lambda: "Je huur is zo laag dat je hem zelf moet kunnen betalen.",
        "pension": lambda: "Rond en na je AOW-leeftijd gelden er andere bedragen. Reken het na bij de Belastingdienst.",
        "childcare": lambda: "Gaat je kind naar een geregistreerde opvang en werken of studeren jullie allebei? Dan heb je hier vaak recht op. Hoeveel hangt af van de uren en het tarief, dus reken het na bij de Belastingdienst.",
    }[uit.reden]()


def _opmerkingen(soort: str, uit: Uitkomst, s: Situatie) -> list[str]:
    if uit.status != "yes":
        return []
    notities = []
    if soort == "zorgtoeslag":
        notities.append("Je moet een Nederlandse zorgverzekering hebben." + (" Dit bedrag is voor jullie samen." if s.partner else ""))
        if any(regels.leeftijd(k, date(s.jaar, 12, 31)) >= 18 for k in s.kinderen if k):
            notities.append("Een kind van 18 of ouder vraagt zelf zorgtoeslag aan.")
    if soort == "kindgebonden_budget":
        notities.append("Dit geldt als je kinderbijslag krijgt voor je kinderen. Meestal komt het dan vanzelf.")
    if soort == "huurtoeslag":
        groot = sum(regels.leeftijd(k, date(s.jaar, 1, 1)) >= 18 for k in s.kinderen if k)
        if s.andere_volwassenen or groot:
            notities.append("Er wonen nog andere volwassenen bij je. Hun inkomen en vermogen tellen ook mee, en zitten nog niet in dit bedrag. Het kan dus lager zijn.")
    return notities


def _verschil(maandbedrag: int | None, uit: Uitkomst, ontvangt: int | None, advies: dict | None) -> str | None:
    """Alleen bij wat je geregeld hebt: klopt het nog met wat we nu uitrekenen?"""
    if not advies or advies["status"] != "done" or uit.status not in ("yes", "no"):
        return None
    nu = maandbedrag or 0
    if ontvangt is not None:
        if ontvangt - nu >= VERSCHIL:
            return f"Je krijgt {_euro(ontvangt)} per maand en wij schatten {_euro(nu)}. Kijk of je gegevens bij de Belastingdienst nog kloppen, anders moet je misschien terugbetalen."
        if nu - ontvangt >= VERSCHIL:
            return f"Je krijgt {_euro(ontvangt)} per maand en wij schatten {_euro(nu)}. Misschien heb je recht op meer."
        return None
    toen = advies["outcome"].get("monthly")
    if toen is not None and abs(toen - nu) >= VERSCHIL:
        return f"Toen je dit regelde schatten we {_euro(toen)} per maand, nu {_euro(nu)}. Geef door wat er veranderd is."
    return None


def onderwerp(soort: str, jaar: int) -> str:
    return f"{soort}:{jaar}"


def _reken_uit(jaar: int) -> tuple[dict, dict, dict, list[dict]]:
    eigen = benefits_col.find_one({"year": jaar}) or {}
    velden, situatie, zonder_datum = _situatie(jaar)
    per_soort = jaarregels.van_jaar(jaar, BEREKEND)
    adviezen_nu = adviezen.van(MODULE)
    uit = []
    for soort, naam in SOORTEN.items():
        regel = per_soort.get(soort)
        if soort in BEREKEND and not regel:
            continue
        w = regel["values"] if regel else {}
        uitkomst = regels.bereken(soort, situatie, w) if regel else regels.opvang(situatie)
        bedrag = uitkomst.maanden[regels.vanaf(uitkomst.maanden, vandaag(), jaar) - 1] if uitkomst.status == "yes" else None
        advies = adviezen_nu.get(onderwerp(soort, jaar))
        ontvangt = (eigen.get("received") or {}).get(soort)
        uit.append({
            "kind": soort, "name": naam, "outcome": uitkomst.status, "monthly": bedrag,
            "yearly": sum(uitkomst.maanden) if uitkomst.status == "yes" else None,
            "short": KORT.get(uitkomst.reden), "reason": _reden(soort, uitkomst, situatie, w, zonder_datum), "missing": list(uitkomst.mist),
            "notes": _opmerkingen(soort, uitkomst, situatie),
            "status": advies["status"] if advies else None, "statusAt": advies["statusAt"] if advies else None,
            "received": ontvangt, "change": _verschil(bedrag, uitkomst, ontvangt, advies),
            "sources": regel["sourceUrls"] if regel else [], "checkedAt": regel["checkedAt"] if regel else None,
        })
    return eigen, velden, per_soort, uit


def overzicht(jaar: int) -> dict:
    _, velden, _, uit = _reken_uit(jaar)
    telt = [t for t in uit if t["outcome"] == "yes" and t["status"] != "dismissed"]
    return {
        "year": jaar, "years": jaren(), "situation": velden, "benefits": uit,
        "monthly": sum(t["monthly"] for t in telt),
        "openMonthly": sum(t["monthly"] for t in telt if t["status"] is None),
        "applyUntil": AANVRAGEN_TOT.get(jaar), "calculator": PROEFBEREKENING,
    }


def zet_status(jaar: int, soort: str, status: str | None, ontvangt: int | None) -> None:
    """Wat je met deze toeslag deed, met de uitkomst en gegevens van nu erbij."""
    zet(jaar, {f"received.{soort}": ontvangt if status == "done" else None})
    _, velden, per_soort, uit = _reken_uit(jaar)
    toeslag = next(t for t in uit if t["kind"] == soort)
    adviezen.zet(
        MODULE, onderwerp(soort, jaar), status,
        uitkomst={"result": toeslag["outcome"], "monthly": toeslag["monthly"], "reason": toeslag["reason"]},
        gegevens={naam: v["value"] if isinstance(v, dict) else v for naam, v in velden.items()},
        regels=[per_soort[soort]["_id"]] if soort in per_soort else [], mist=toeslag["missing"],
    )
