"""Rekenregels voor toeslagen: waar heb je volgens je gegevens recht op, waarom, en wat weten we nog niet?

Zonder FastAPI of database, zodat ze los te testen zijn. Bedragen in centen. Het is een schatting: de Dienst
Toeslagen rekent met je hele inkomen en je echte situatie, en doet dat achteraf nog een keer.

Weten we iets nog niet, dan rekenen we eerst met het gunstigste wat het kan zijn. Komt er dan nog niets uit, dan is
het antwoord toch zeker en hoef je het niet op te zoeken.
"""
from dataclasses import dataclass, replace
from datetime import date

JAAR_MINIMUM = 2_400          # onder € 24 per jaar wordt er niets uitbetaald
AOW = 67                      # daarboven gelden bij de huurtoeslag andere regels, die kennen we niet
OPVANG_TOT = 13               # ongeveer tot de middelbare school


@dataclass(frozen=True)
class Situatie:
    """None = weten we niet."""
    jaar: int
    geboren: date | None = None
    partner: bool | None = None                   # toeslagpartner
    kinderen: tuple[date | None, ...] = ()
    andere_volwassenen: int = 0                   # behalve jij en je partner
    inkomen: int | None = None
    inkomen_partner: int | None = None
    vermogen: int | None = None
    vermogen_partner: int | None = None
    koop: bool | None = None                      # eigen huis
    huur: int | None = None                       # kale huur per maand


@dataclass(frozen=True)
class Uitkomst:
    status: str                                   # yes, no, missing of check (zelf narekenen)
    maanden: tuple[int, ...] = ()                 # bedrag per maand, januari eerst
    reden: str | None = None                      # waarom niet
    mist: tuple[str, ...] = ()


def leeftijd(geboren: date, op: date) -> int:
    return op.year - geboren.year - ((op.month, op.day) < (geboren.month, geboren.day))


def _maanden(jaar: int) -> list[date]:
    return [date(jaar, m, 1) for m in range(1, 13)]


def _hele_euros(centen: float) -> int:
    return int(centen + 1e-6) // 100 * 100


def _inkomen(s: Situatie) -> int:
    return s.inkomen + (s.inkomen_partner if s.partner else 0)


def _vermogen(s: Situatie) -> int:
    return s.vermogen + (s.vermogen_partner if s.partner else 0)


def _met(s: Situatie) -> str:
    return "partner" if s.partner else "single"


Bedragen = tuple[list[float], str | None]  # per maand, en anders waarom niet


def _zorg(s: Situatie, w: dict) -> Bedragen:
    volwassen = [leeftijd(s.geboren, m) >= 18 for m in _maanden(s.jaar)]
    if not any(volwassen):
        return [], "age"
    if _vermogen(s) > w["maxAssets"][_met(s)]:
        return [], "assets"
    norm = w["normPct"][_met(s)] / 100 * w["threshold"] + w["taperPct"] / 100 * max(_inkomen(s) - w["threshold"], 0)
    per_jaar = w["premium"] * (2 if s.partner else 1) - norm
    return [per_jaar / 12 if v else 0 for v in volwassen], "income"


def _kind(s: Situatie, w: dict) -> Bedragen:
    per_maand = []
    for maand in _maanden(s.jaar):
        jaren = [leeftijd(k, maand) for k in s.kinderen if k <= maand]
        jaren = [j for j in jaren if j < 18]
        bedrag = sum(w["child"] + (w["extra16"] if j >= 16 else w["extra12"] if j >= 12 else 0) for j in jaren)
        per_maand.append(bedrag + (0 if s.partner else w["singleParent"]) if jaren else 0)
    if not any(per_maand):
        return [], "children"
    if _vermogen(s) > w["maxAssets"][_met(s)]:
        return [], "assets"
    af = w["taperPct"] / 100 * max(_inkomen(s) - w["threshold"][_met(s)], 0)
    return [max(b - af, 0) / 12 for b in per_maand], "income"


def _huur(s: Situatie, w: dict) -> Bedragen:
    if s.koop:
        return [], "owner"
    personen = 1 + bool(s.partner) + len(s.kinderen) + s.andere_volwassenen
    wie = "single" if personen == 1 else "more"
    if _vermogen(s) > w["maxAssets"][_met(s)]:
        return [], "assets"
    af = w["taperPct"][wie] / 100 * max(_inkomen(s) - w["threshold"][wie], 0) / 12
    grens = w["cap"]["upTo2" if personen <= 2 else "from3"]
    uit, volwassen = [], False
    for maand in _maanden(s.jaar):
        jaren = leeftijd(s.geboren, maand)
        if jaren < 18:
            uit.append(0)
            continue
        volwassen = True
        huur = min(s.huur, w["quality"] if jaren < 21 and not s.kinderen else w["maxRent"])
        deel = sum(
            max(min(huur, tot) - van, 0) * pct
            for van, tot, pct in ((w["base"][wie], w["quality"], 1.0), (w["quality"], grens, 0.65), (grens, w["maxRent"], 0.40))
        )
        uit.append(max(deel - af, 0))
    if not volwassen:
        return [], "age"
    return uit, "rent" if s.huur <= w["base"][wie] else "income"


REKEN = {"zorgtoeslag": _zorg, "kindgebonden_budget": _kind, "huurtoeslag": _huur}
# Wat je ervoor moet weten, in de volgorde waarin we het vragen
NODIG = {
    "zorgtoeslag": ("birthDate", "partner", "income", "partnerIncome", "assets", "partnerAssets"),
    "kindgebonden_budget": ("childBirthDate", "partner", "income", "partnerIncome", "assets", "partnerAssets"),
    "huurtoeslag": ("birthDate", "owner", "rent", "partner", "income", "partnerIncome", "assets", "partnerAssets"),
}


def _mist(soort: str, s: Situatie) -> tuple[str, ...]:
    onbekend = {
        "birthDate": s.geboren is None, "childBirthDate": None in s.kinderen, "partner": s.partner is None,
        "income": s.inkomen is None, "partnerIncome": bool(s.partner) and s.inkomen_partner is None,
        "assets": s.vermogen is None, "partnerAssets": bool(s.partner) and s.vermogen_partner is None,
        "owner": s.koop is None and s.huur is None, "rent": s.koop is False and s.huur is None,
    }
    return tuple(wat for wat in NODIG[soort] if onbekend[wat])


def _gunstigst(s: Situatie, w: dict) -> list[Situatie]:
    """De situatie met op elke open plek het gunstigste; met en zonder partner als we dat niet weten."""
    jong = date(s.jaar - 16, 1, 1)  # het hoogste bedrag per kind
    vol = replace(
        s, geboren=s.geboren or date(s.jaar - 40, 1, 1), kinderen=tuple(k or jong for k in s.kinderen),
        inkomen=s.inkomen or 0, inkomen_partner=s.inkomen_partner or 0, vermogen=s.vermogen or 0,
        vermogen_partner=s.vermogen_partner or 0, koop=bool(s.koop), huur=w.get("maxRent", 0) if s.huur is None else s.huur,
    )
    return [vol] if s.partner is not None else [replace(vol, partner=False), replace(vol, partner=True)]


def _reken(soort: str, s: Situatie, w: dict) -> tuple[tuple[int, ...], str | None]:
    bedragen, reden = REKEN[soort](s, w)
    maanden = tuple(_hele_euros(max(b, 0)) for b in bedragen)
    return (maanden, None) if sum(bedragen) >= JAAR_MINIMUM and any(maanden) else ((), reden)


def bereken(soort: str, s: Situatie, w: dict) -> Uitkomst:
    kan = [_reken(soort, optie, w) for optie in _gunstigst(s, w)]
    if not any(maanden for maanden, _ in kan):
        return Uitkomst("no", reden=kan[0][1])
    if soort == "huurtoeslag" and s.geboren and leeftijd(s.geboren, date(s.jaar, 12, 31)) >= AOW:
        return Uitkomst("check", reden="pension")
    if mist := _mist(soort, s):
        return Uitkomst("missing", mist=mist)
    return Uitkomst("yes", maanden=kan[0][0])


def opvang(s: Situatie) -> Uitkomst:
    """Kinderopvangtoeslag hangt af van de opvang, de uren en het werk van jullie allebei: die rekenen we niet uit."""
    eind = date(s.jaar, 12, 31)
    jong = [k for k in s.kinderen if k and k <= eind and leeftijd(k, date(s.jaar, 1, 1)) < OPVANG_TOT]
    if jong:
        return Uitkomst("check", reden="childcare")
    return Uitkomst("missing", mist=("childBirthDate",)) if None in s.kinderen else Uitkomst("no", reden="young_children")


def inkomensgrens(soort: str, s: Situatie, w: dict) -> int:
    """Vanaf ongeveer welk (gezamenlijk) inkomen je in deze situatie niets meer krijgt, op honderd euro. Weten we nog
    niet of je een toeslagpartner hebt, dan de hoogste van de twee."""
    def grens(vol: Situatie) -> int:
        laag, hoog = 0, 30_000_000
        while hoog - laag > 100:
            midden = (laag + hoog) // 2
            laag, hoog = (midden, hoog) if _reken(soort, replace(vol, inkomen=midden), w)[0] else (laag, midden)
        return round(laag / 10_000) * 10_000

    return max(grens(replace(o, inkomen_partner=0, vermogen=0, vermogen_partner=0)) for o in _gunstigst(s, w))


def vanaf(maanden: tuple[int, ...], op: date, jaar: int) -> int:
    """De maand waar het bedrag bij hoort dat we laten zien: deze maand, of anders de eerste waarin je iets krijgt."""
    nu = op.month if op.year == jaar else 1
    return next((m for m in [*range(nu, 13), *range(nu - 1, 0, -1)] if maanden[m - 1]), nu)
