"""Rekenregels voor vaste lasten: huidig bedrag, bedrag per maand, einddatum en opzegdeadline.

Staat los van de router, zodat de app (routers/lasten.py) en de ochtendmelding
(routers/push.py) precies hetzelfde rekenen.

Datums rekenen we als kalenderdag in Nederlandse tijd. De app stuurt een datum als
"2027-01-01T00:00:00Z" (middernacht UTC); in Amsterdam is dat 01:00 op dezelfde dag.
"""
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from dateutil.relativedelta import relativedelta

TIJDZONE = ZoneInfo("Europe/Amsterdam")

# Hoeveel maanden één betaling dekt
MAANDEN_PER = {"month": 1, "quarter": 3, "year": 12}


def vandaag() -> date:
    return datetime.now(TIJDZONE).date()


def als_dag(waarde) -> date | None:
    """datetime uit MongoDB of de app → kalenderdag in Nederland."""
    if waarde is None:
        return None
    if isinstance(waarde, datetime):
        if waarde.tzinfo is None:
            waarde = waarde.replace(tzinfo=timezone.utc)
        return waarde.astimezone(TIJDZONE).date()
    return waarde


def als_datetime(dag: date | None) -> datetime | None:
    """Kalenderdag → middernacht UTC, dezelfde vorm als de app stuurt."""
    return datetime.combine(dag, time(), tzinfo=timezone.utc) if dag else None


def loopt_nog(contract: dict) -> bool:
    """Telt dit contract nu mee? Niet beëindigd, of opgezegd per een datum die nog moet komen."""
    einde = contract.get("archivedAt")
    if einde is None:
        return True
    if einde.tzinfo is None:
        einde = einde.replace(tzinfo=timezone.utc)
    return einde > datetime.now(timezone.utc)


def lopend_filter() -> dict:
    """MongoDB-query voor contracten die nu meetellen (zelfde regel als loopt_nog)."""
    return {"$or": [{"archivedAt": None}, {"archivedAt": {"$gt": datetime.now(timezone.utc)}}]}


def huidige_prijs(prijzen: list[dict], op: date | None = None) -> dict | None:
    """Het bedrag dat nu geldt: de laatste regel die al ingegaan is.
    Gaan ze allemaal pas later in (net afgesloten), dan de eerste."""
    if not prijzen:
        return None
    op = op or vandaag()
    gesorteerd = sorted(prijzen, key=lambda p: als_dag(p["since"]))
    ingegaan = [p for p in gesorteerd if als_dag(p["since"]) <= op]
    return ingegaan[-1] if ingegaan else gesorteerd[0]


def kosten_in_jaar(contract: dict, jaar: int) -> int:
    """Wat je in een kalenderjaar aan dit contract betaalt (of verwacht te betalen), in centen.

    Per maand: liep het in die maand (al was het maar één dag), en welk bedrag gold toen?
    Begonnen op 30 januari = januari telt mee; opgezegd per 1 januari = januari niet meer.
    Het bedrag is dat van de eerste van de maand, of van de startdag als het later in de maand begon.
    Loopt vanaf de startdatum (of het eerste bedrag) tot het beëindigd is, of tot de einddatum als
    het daar stopt. Zelfde regel als het jaaroverzicht in de app (frontend/src/utils/geld.js).
    """
    prijzen = sorted(contract.get("prices") or [], key=lambda p: als_dag(p["since"]))
    if not prijzen:
        return 0
    begin = als_dag(contract.get("startDate")) or als_dag(prijzen[0]["since"])
    einde = als_dag(contract.get("archivedAt")) or (als_dag(contract.get("endDate")) if contract.get("renewal") == "ends" else None)
    totaal = 0.0
    for maand in range(1, 13):
        eerste = date(jaar, maand, 1)
        volgende = date(jaar + 1, 1, 1) if maand == 12 else date(jaar, maand + 1, 1)
        if begin >= volgende or (einde and einde <= eerste):
            continue  # liep deze maand geen dag
        peildag = max(eerste, begin)
        geldend = [p for p in prijzen if als_dag(p["since"]) <= peildag]
        # Bedrag gaat pas later in de maand in (en er is geen eerder bedrag): dat bedrag
        prijs = geldend[-1] if geldend else next((p for p in prijzen if als_dag(p["since"]) < volgende), None)
        if prijs:
            totaal += prijs["amount"] / MAANDEN_PER[prijs["per"]]
    return round(totaal)


def per_maand(prijs: dict | None) -> int:
    """Bedrag omgerekend naar per maand, in centen (afgerond)."""
    if not prijs:
        return 0
    return round(prijs["amount"] / MAANDEN_PER[prijs["per"]])


def _stap(contract: dict) -> relativedelta:
    return relativedelta(**{contract.get("renewUnit") or "years": contract.get("renewEvery") or 1})


def _termijn(contract: dict) -> relativedelta:
    if contract.get("noticeEvery") and contract.get("noticeUnit"):
        return relativedelta(**{contract["noticeUnit"]: contract["noticeEvery"]})
    return relativedelta()


def _einde_na(contract: dict, grens: date) -> date:
    """Bij stilzwijgend verlengen: de eerste einddatum (origineel + n verlengingen) op of na grens.
    Vanaf het origineel rekenen (einde + n stappen), niet stap voor stap verschuiven:
    31 jan + 1 maand = 28 feb, en daarna moet het weer 31 maart worden, niet 28 maart."""
    einde = als_dag(contract["endDate"])
    n = 0
    volgende = einde
    while volgende < grens:
        n += 1
        volgende = einde + _stap(contract) * n
    return volgende


def volgende_einde(contract: dict, op: date | None = None) -> date | None:
    """Eerstvolgende einddatum.

    - monthly (per maand opzegbaar) of geen einddatum: geen
    - ends: de einddatum, ook als die al voorbij is (dan is het contract afgelopen)
    - renews: de einddatum, telkens doorgeschoven met de verlengperiode tot hij vandaag
      of later is. Uitgerekend in plaats van opgeslagen, zodat hij nooit veroudert.
    """
    if contract.get("renewal") == "monthly" or contract.get("endDate") is None:
        return None
    if contract.get("renewal") == "ends":
        return als_dag(contract["endDate"])
    return _einde_na(contract, op or vandaag())


def opzeggen_voor(contract: dict, op: date | None = None) -> date | None:
    """Uiterlijke opzegdatum: einddatum min de opzegtermijn (zonder termijn: de einddatum).

    Bij stilzwijgend verlengen de eerstvolgende deadline die nog kan: is die van deze ronde
    al voorbij, dan wordt het contract sowieso verlengd en telt de deadline van de ronde erna.
    """
    if contract.get("renewal") == "monthly" or contract.get("endDate") is None:
        return None
    if contract.get("renewal") == "ends":
        return als_dag(contract["endDate"]) - _termijn(contract)
    op = op or vandaag()
    einde = _einde_na(contract, op)
    while einde - _termijn(contract) < op:
        einde = _einde_na(contract, einde + relativedelta(days=1))
    return einde - _termijn(contract)


def verrijk(contract: dict) -> dict:
    """Voeg de uitgerekende velden toe voor de app (zie models.Contract)."""
    prijs = huidige_prijs(contract.get("prices", []))
    contract["currentPrice"] = prijs
    contract["monthly"] = per_maand(prijs) if loopt_nog(contract) else 0
    contract["nextEnd"] = als_datetime(volgende_einde(contract))
    contract["cancelBy"] = als_datetime(opzeggen_voor(contract))
    return contract


# ---------- Ochtendmelding ----------

VOORAF = 14  # dagen vóór de opzegdeadline een melding
MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"]


def kort(dag: date) -> str:
    return f"{dag.day} {MAANDEN[dag.month - 1]}"


def meldingen_voor(contract: dict, op: date | None = None) -> list[tuple[str, str]]:
    """Wat er vandaag over dit contract te melden is: [(sleutel, tekst)].

    De sleutel (bijv. "opzeg:2027-01-01") onthouden we na het versturen, zodat dezelfde
    melding maar één keer komt. Een gemiste ochtend (server stuk) halen we zo ook nog in.
    """
    op = op or vandaag()
    # Beëindigd, of al opgezegd per een latere datum: dan valt er niets meer te melden
    if contract.get("archivedAt") is not None:
        return []
    gehad = set(contract.get("notified") or [])
    uit = []

    deadline = opzeggen_voor(contract, op)
    einde = volgende_einde(contract, op)
    if deadline and deadline - relativedelta(days=VOORAF) <= op <= deadline:
        sleutel = f"opzeg:{deadline.isoformat()}"
        if sleutel not in gehad:
            uit.append((sleutel, f"opzeggen vóór {kort(deadline)}" if deadline > op else "vandaag laatste dag om op te zeggen"))

    if einde and einde <= op <= einde + relativedelta(days=3):
        sleutel = f"einde:{einde.isoformat()}"
        if sleutel not in gehad:
            if contract.get("renewal") == "renews":
                uit.append((sleutel, "wordt vandaag verlengd"))
            else:
                uit.append((sleutel, "loopt vandaag af" if einde == op else f"is op {kort(einde)} afgelopen"))
    return uit
