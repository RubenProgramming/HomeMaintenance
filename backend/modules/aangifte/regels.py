"""Belasting: stukken verzamelen voor de aangifte inkomstenbelasting.

Rekenregels zonder FastAPI, zodat ze los te testen zijn:
- terugkerende posten van vorig jaar staan dit jaar vanzelf als "verwacht" klaar
- de stand op 31 december van een rekening is de stand op 1 januari van het jaar erna
- de herinnering in februari en maart als er nog stukken ontbreken
"""
from datetime import date

from pymongo.errors import DuplicateKeyError

from modules.aangifte.gegevens import met_documenten, stukken, tax_items_col
from modules.inkomen.gegevens import businesses_col, jobs_col
from modules.inkomen.regels import jaaroverzicht, zzp_jaar
from modules.lasten.gegevens import contracts_col
from modules.lasten.regels import kosten_in_jaar

# Wat er van een post meegaat naar volgend jaar. Bedrag, datum en documenten niet: die zijn per jaar.
# Van de box 3-cijfers alleen het rekeningnummer; de gegevens van een gift (akte) blijven gelden.
# Van een onderneming (ZZP) de vaste gegevens, niet de cijfers of welke stukken je al had.
MEE_NAAR_VOLGEND_JAAR = ("kind", "title", "counterparty", "recurring", "periodic", "notes", "asset", "gift", "income", "accountId")
ZZP_VAST = ("form", "kvk", "kor")

def zzp_stukken(business: dict) -> list[str]:
    """Welke stukken een onderneming per jaar nodig heeft (zelfde lijst als zzpStukken in de frontend).
    Balans alleen bij "onderneming"; geen btw-aangiftes in de KOR."""
    stukken = ["results"]
    if business.get("form") == "enterprise":
        stukken.append("balance")
    if not business.get("kor"):
        stukken += ["vat1", "vat2", "vat3", "vat4"]
    return stukken


def zzp_status(post: dict) -> str | None:
    """Een eigen onderneming is pas binnen als omzet, kosten en alle stukken er zijn; een document
    of een vinkje alleen is niet genoeg. None voor andere posten, en als hij "niet nodig" is."""
    business = post.get("business")
    if post.get("kind") != "income" or post.get("income") != "business" or not business:
        return None
    if post.get("status") == "skipped":
        return None
    compleet = (
        business.get("revenue") is not None
        and business.get("costs") is not None
        and set(zzp_stukken(business)) <= set(business.get("received") or [])
    )
    return "received" if compleet else "expected"


# Herinneren in de eerste week van februari (de meeste jaaropgaven zijn dan binnen)
# en van maart (de aangifte gaat open).
HERINNER_MAANDEN = {2: "februari", 3: "maart"}
HERINNER_DAGEN = 7


def zet_klaar(jaar: int, huidig_jaar: int) -> int:
    """Terugkerende posten doorzetten tot en met `jaar` (niet verder dan het huidige jaar).

    Per jaar kijken we naar het jaar ervoor, oudste eerst: zo komt een post uit 2024 ook in 2026
    als je 2025 nooit opende. De unieke index op (year, sourceId) voorkomt dubbele posten.
    Geeft het aantal nieuwe posten terug.
    """
    eerste = tax_items_col.find_one(sort=[("year", 1)], projection={"year": 1})
    if not eerste:
        return 0
    nieuw = 0
    for j in range(eerste["year"] + 1, min(jaar, huidig_jaar) + 1):
        for bron in tax_items_col.find({"year": j - 1, "recurring": True}):
            if tax_items_col.find_one({"year": j, "sourceId": bron["_id"]}, projection={"_id": 1}):
                continue
            post = {veld: bron.get(veld) for veld in MEE_NAAR_VOLGEND_JAAR}
            post.update({
                "year": j, "amount": None, "date": None, "status": "expected",
                "documents": [], "sourceId": bron["_id"],
                "box3": {"accountNumber": bron["box3"].get("accountNumber")} if bron.get("box3") else None,
                "business": {**{v: bron["business"].get(v) for v in ZZP_VAST}, "kor": bool(bron["business"].get("kor")), "received": []}
                if bron.get("business") else None,
            })
            try:
                tax_items_col.insert_one(post)
                nieuw += 1
            except DuplicateKeyError:
                pass  # tegelijk door een ander verzoek klaargezet
    return nieuw


def zzp_winst(post: dict) -> int | None:
    """Eigen onderneming: de winst (omzet min kosten, zonder btw) is het bedrag van de post.
    None als het geen ZZP-post is of omzet of kosten nog leeg zijn. Verlies telt als 0."""
    if post.get("kind") != "income" or post.get("income") != "business":
        return None
    cijfers = post.get("business") or {}
    if cijfers.get("revenue") is None or cijfers.get("costs") is None:
        return None
    return max(cijfers["revenue"] - cijfers["costs"], 0)


def schuif_door(jaar: int) -> None:
    """Bezit & schulden: de stand op 31 december (box3.endValue) en die op 1 januari van het jaar
    erna (amount van de doorgezette post) zijn hetzelfde getal. Wat je als eerste invult, vult het
    andere aan zolang dat nog leeg is. Kijkt naar `jaar` en het jaar erna (vanuit beide kanten)."""
    for post in tax_items_col.find({"year": {"$in": [jaar, jaar + 1]}, "kind": "bank", "sourceId": {"$ne": None}}):
        bron = tax_items_col.find_one({"_id": post["sourceId"]}, {"box3": 1})
        if not bron:
            continue
        eind = (bron.get("box3") or {}).get("endValue")
        if post.get("amount") is None and eind is not None:
            tax_items_col.update_one({"_id": post["_id"], "amount": None}, {"$set": {"amount": eind}})
        elif post.get("amount") is not None and eind is None:
            tax_items_col.update_one(
                {"_id": bron["_id"]},
                {"$set": {"box3": {**(bron.get("box3") or {}), "endValue": post["amount"]}}},
            )


def koppel_contracten(jaar: int, huidig_jaar: int) -> None:
    """Contracten uit Vaste lasten die meetellen voor de belasting (taxKind) als post in `jaar`.

    Het bedrag is wat je dat jaar aan het contract betaalt en rekent steeds opnieuw mee (een
    nieuw bedrag in Vaste lasten = een nieuw bedrag hier), tot je het bedrag van de jaaropgave
    invult (amountOverride): dat gaat voor, het berekende blijft bewaard in calculatedAmount.
    Bij giften komen ANBI, RSIN, periodiek en de akte van het contract (één keer invullen in
    Vaste lasten, elk jaar goed). Titel, status en documenten zijn van jou. Telt een contract niet meer mee, dan verdwijnt de post, tenzij er al documenten bij zitten:
    dan blijft hij staan en rekent het bedrag niet meer mee (linked = False). Zet je het contract
    later weer aan, dan is het dezelfde post (contractId blijft bewaard).
    """
    if jaar > huidig_jaar:
        return
    gekoppeld = set()
    for contract in contracts_col.find({"taxKind": {"$ne": None}}):
        kosten = kosten_in_jaar(contract, jaar)
        if kosten <= 0:
            continue
        gekoppeld.add(contract["_id"])
        zet = {"calculatedAmount": kosten, "kind": contract["taxKind"], "linked": True}
        if contract["taxKind"] == "gift" and (contract.get("taxGift") or contract.get("taxPeriodic")):
            zet.update({"gift": contract.get("taxGift"), "periodic": bool(contract.get("taxPeriodic"))})
        nieuw = {
            "title": contract["name"], "counterparty": contract.get("provider"), "date": None,
            "status": "expected", "recurring": False, "periodic": False, "notes": None,
            "documents": [], "sourceId": None, "amount": kosten, "amountOverride": False,
        }
        try:
            tax_items_col.update_one(
                {"year": jaar, "contractId": contract["_id"]},
                {"$set": zet, "$setOnInsert": {k: v for k, v in nieuw.items() if k not in zet}},
                upsert=True,
            )
        except DuplicateKeyError:
            pass  # tegelijk door een ander verzoek aangemaakt
        # Het bedrag volgt het contract, behalve als je het bedrag van de jaaropgave invulde
        tax_items_col.update_one(
            {"year": jaar, "contractId": contract["_id"], "amountOverride": {"$ne": True}},
            {"$set": {"amount": kosten}},
        )
    for post in met_documenten(list(tax_items_col.find({"year": jaar, "contractId": {"$ne": None}}))):
        if post["contractId"] in gekoppeld:
            continue
        if post["documents"]:
            if post.get("linked"):
                tax_items_col.update_one({"_id": post["_id"]}, {"$set": {"linked": False}})
        else:
            tax_items_col.delete_one({"_id": post["_id"]})


def _zelfde_naam(post: dict, van: str) -> bool:
    naam = van.strip().lower()
    return naam in (post.get("counterparty") or "").lower() or naam in post["title"].lower()


def koppel_banen(jaar: int, huidig_jaar: int) -> None:
    """Voor elke loondienst waar je dat jaar loon van krijgt één jaaropgave op de lijst.

    Staat er al een post van die werkgever, dan is dat hem. Die komt voortaan van de loondienst en
    niet meer van vorig jaar (recurring uit): na je laatste werkdag houdt hij dan vanzelf op.
    Verwijderde je de post, dan komt hij dat jaar niet terug (taxSkip op de baan).
    """
    if jaar > huidig_jaar:
        return
    for baan in jobs_col.find():
        if jaar in (baan.get("taxSkip") or []) or tax_items_col.find_one({"year": jaar, "jobId": baan["_id"]}):
            continue
        if jaaroverzicht(baan, jaar)["gross"] <= 0:
            continue
        los = tax_items_col.find({"year": jaar, "kind": "income", "income": {"$ne": "business"}, "jobId": None, "contractId": None})
        bestaand = next((p for p in los if _zelfde_naam(p, baan["employer"])), None)
        try:
            if bestaand:
                tax_items_col.update_one({"_id": bestaand["_id"]}, {"$set": {"jobId": baan["_id"], "recurring": False}})
            else:
                tax_items_col.insert_one({
                    "year": jaar, "kind": "income", "income": "salary", "title": "Jaaropgave", "counterparty": baan["employer"],
                    "amount": None, "date": None, "status": "expected", "recurring": False, "periodic": False,
                    "notes": None, "documents": [], "sourceId": None, "jobId": baan["_id"],
                })
        except DuplicateKeyError:
            pass  # tegelijk door een ander verzoek gemaakt


def _losse_zzp_post(bedrijf: dict, jaar: int) -> dict | None:
    """Een post die je zelf al bij Aangifte zette en die van deze onderneming is: dezelfde naam,
    of de enige als je ook maar één onderneming hebt."""
    los = list(tax_items_col.find({"year": jaar, "kind": "income", "income": "business", "businessId": None}))
    gevonden = next((p for p in los if _zelfde_naam(p, bedrijf["name"])), None)
    if not gevonden and len(los) == 1 and businesses_col.count_documents({}) == 1:
        gevonden = los[0]
    return gevonden


def koppel_bedrijven(jaar: int, huidig_jaar: int) -> None:
    """De cijfers van elke eigen onderneming (Inkomen) als post in `jaar`, zodra er bedragen in staan.

    Omzet en kosten zijn de opgetelde bedragen en rekenen steeds opnieuw mee, tot je zelf iets anders
    invult (amountOverride). Naam, KvK, KOR en "opgeven als" komen van de onderneming; stukken,
    documenten en notities zijn van jou. Stond er al een post, dan is dat hem, en blijven de cijfers die
    je daar invulde staan. Staat er dat jaar niets meer in, dan verdwijnt een post waar jij niets aan toevoegde.
    """
    if jaar > huidig_jaar:
        return
    for bedrijf in businesses_col.find():
        cijfers = zzp_jaar(bedrijf, jaar)
        berekend = {"revenue": cijfers["revenue"], "costs": cijfers["costs"]} if cijfers["count"] else None
        post = tax_items_col.find_one({"year": jaar, "businessId": bedrijf["_id"]})
        if not post:
            if not berekend or jaar in (bedrijf.get("taxSkip") or []):
                continue
            post = _losse_zzp_post(bedrijf, jaar)
            if post:
                eigen = post.get("business") or {}
                ingevuld = eigen.get("revenue") is not None or eigen.get("costs") is not None
                zelfde = eigen.get("revenue") == berekend["revenue"] and eigen.get("costs") == berekend["costs"]
                koppeling = {"businessId": bedrijf["_id"], "recurring": False, "amountOverride": ingevuld and not zelfde}
                try:
                    tax_items_col.update_one({"_id": post["_id"]}, {"$set": koppeling})
                except DuplicateKeyError:
                    continue  # tegelijk door een ander verzoek gekoppeld
                post.update(koppeling)
            else:
                post = {
                    "year": jaar, "kind": "income", "income": "business", "title": "Eigen onderneming", "counterparty": bedrijf["name"],
                    "amount": None, "date": None, "status": "expected", "recurring": False, "periodic": False, "notes": None,
                    "documents": [], "sourceId": None, "businessId": bedrijf["_id"], "amountOverride": False,
                }
                try:
                    post["_id"] = tax_items_col.insert_one(post).inserted_id
                except DuplicateKeyError:
                    continue
        eigen = post.get("business") or {}
        ontvangen = eigen.get("received") or []
        if not berekend and not (stukken.van(post["_id"])[post["_id"]] or post.get("notes") or post.get("amountOverride") or ontvangen):
            tax_items_col.delete_one({"_id": post["_id"]})
            continue
        bron = eigen if post.get("amountOverride") else (berekend or {})
        zet = {
            "counterparty": bedrijf["name"],
            "calculatedBusiness": berekend,
            "business": {
                "revenue": bron.get("revenue"), "costs": bron.get("costs"), "form": bedrijf.get("form", "other"),
                "kvk": bedrijf.get("kvk"), "kor": bool(bedrijf.get("kor")), "received": ontvangen,
            },
        }
        nieuw = {**post, **zet}
        zet["amount"] = zzp_winst(nieuw)
        zet["status"] = zzp_status(nieuw) or post["status"]
        if any(post.get(k) != v for k, v in zet.items()):
            tax_items_col.update_one({"_id": post["_id"]}, {"$set": zet})


def met_verwachting(posten: list[dict]) -> list[dict]:
    """Bij een jaaropgave van een loondienst: het fiscaal loon dat we op grond van het contract verwachten."""
    for post in posten:
        if post.get("jobId") and (baan := jobs_col.find_one({"_id": post["jobId"]})):
            post["expectedAmount"] = jaaroverzicht(baan, post["year"])["taxable"]
    return posten


def herinnering(op: date) -> tuple[str, str, str] | None:
    """(sleutel, titel, tekst) als er vandaag een herinnering hoort, anders None.

    In februari 2027 gaat het om de aangifte over 2026. De sleutel zorgt dat hij per
    maand maar één keer komt (de dagelijkse melding onthoudt welke verstuurd zijn).
    """
    maand = HERINNER_MAANDEN.get(op.month)
    if not maand or op.day > HERINNER_DAGEN:
        return None
    jaar = op.year - 1
    zet_klaar(jaar, op.year)
    koppel_contracten(jaar, op.year)
    koppel_banen(jaar, op.year)
    koppel_bedrijven(jaar, op.year)
    verwacht = list(tax_items_col.find({"year": jaar, "status": "expected"}, {"title": 1}).sort("title", 1))
    if not verwacht:
        return None
    namen = [p["title"] for p in verwacht]
    tekst = ", ".join(namen[:4]) + (f" en nog {len(namen) - 4}" if len(namen) > 4 else "")
    titel = f"Belasting {jaar}: nog {len(namen)} {'stuk' if len(namen) == 1 else 'stukken'} verwacht"
    return f"{jaar}:{maand}", titel, tekst
