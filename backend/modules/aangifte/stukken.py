"""Gegevens uit een stuk voor de belasting halen met Claude (jaaropgave, kwitantie, rekening).

Zelfde aanpak als bij een polis (modules/lasten/polis.py): de tekst uit de PDF, of de PDF of foto zelf als beeld,
en Claude geeft een vast antwoordformaat terug. De app vult er het formulier mee in; jij
controleert het voordat je opslaat.
"""
import base64
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from kern.claude import MAX_SCAN_PAGINAS, als_iso, is_scan, lees_pdf, vraag_claude

MAX_PAGINAS = 20
MAX_TEKENS = 80_000
MAX_FOTO = 5 * 1024 * 1024   # Claude neemt foto's tot 5 MB (de app verkleint ze al bij het uploaden)


class StukGegevens(BaseModel):
    kind: Literal["income", "pension", "gift", "care", "home", "bank", "other"]
    title: str = Field(description="Korte Nederlandse omschrijving, bijv. 'Jaaropgave lijfrente' of 'Gift'")
    counterparty: str | None = Field(description="Wie het stuk stuurt of wie het geld ontving: aanbieder, goed doel, bank, zorgverlener; of null")
    amount: float | None = Field(description="Het bedrag in euro's dat voor de aangifte telt, bijv. 1250.00; of null")
    date: str | None = Field(description="Datum van de betaling of het stuk als JJJJ-MM-DD, of null")
    year: int | None = Field(description="Het belastingjaar waarover het stuk gaat, of null")
    periodic: bool = Field(description="True als het om een periodieke gift gaat (vastgelegd voor minstens 5 jaar)")
    notes: str | None = Field(description="Hoogstens 2 korte zinnen die bij de aangifte handig zijn en nergens anders passen")
    # Alleen bij kind = income; bedragen in euro's
    income: Literal["salary", "business"] | None = Field(description="salary = loon of uitkering (jaaropgave van werkgever of uitkeringsinstantie), business = eigen onderneming of ZZP (winst-en-verliesrekening); null als kind niet income is")
    wageTax: float | None = Field(description="Loon: ingehouden loonheffing (loonbelasting/premie volksverzekeringen) over het jaar, of null")
    laborCredit: float | None = Field(description="Loon: verrekende arbeidskorting over het jaar, of null")
    taxCredit: bool | None = Field(description="Loon: True als er staat dat de loonheffingskorting is toegepast, False als er staat dat die niet is toegepast, anders null")
    revenue: float | None = Field(description="Onderneming: totale omzet zonder btw over het jaar, of null")
    costs: float | None = Field(description="Onderneming: totale kosten zonder btw (directe en algemene kosten samen) over het jaar, of null")
    # Alleen bij kind = bank (bezit en schulden, box 3); bedragen in euro's
    asset: Literal["bank", "investment", "other", "debt"] | None = Field(description="bank = bank- of spaarrekening, investment = beleggingsrekening, other = ander bezit (bijv. crypto of uitgeleend geld), debt = schuld (bijv. studieschuld DUO); null als kind niet bank is")
    accountNumber: str | None = Field(description="Rekeningnummer (IBAN of rekeningnummer bij de broker), of null")
    endValue: float | None = Field(description="Saldo, waarde of schuld op 31 december van het belastingjaar, of null")
    dividendTaxNl: float | None = Field(description="Ingehouden Nederlandse dividendbelasting, of null")
    foreignTax: float | None = Field(description="Ingehouden buitenlandse bronbelasting op dividend, of null")
    dividends: float | None = Field(description="Ontvangen dividend (bruto), of null")
    interest: float | None = Field(description="Ontvangen rente; bij een schuld de betaalde rente; of null")
    deposits: float | None = Field(description="Totaal gestort in het jaar, of null")
    withdrawals: float | None = Field(description="Totaal opgenomen in het jaar, of null")
    # Alleen bij kind = gift
    anbi: bool | None = Field(description="True als er staat dat de ontvanger een ANBI is, False als er staat dat het geen ANBI is, anders null")
    rsin: str | None = Field(description="RSIN of fiscaal nummer van de instelling, of null")
    deed: Literal["notarial", "private"] | None = Field(description="Periodieke gift: notarial = notariële akte, private = onderhandse overeenkomst met de instelling; anders null")
    deedNumber: str | None = Field(description="Periodieke gift: het transactienummer van de overeenkomst, of null")
    deedStart: str | None = Field(description="Periodieke gift: eerste jaar of ingangsdatum van de overeenkomst als JJJJ-MM-DD, of null")
    deedYears: int | None = Field(description="Periodieke gift: looptijd in jaren (meestal 5), of null")


INSTRUCTIE = """Je leest een stuk dat een Nederlands huishouden bewaart voor de aangifte \
inkomstenbelasting: een jaaropgave, kwitantie, betaalbevestiging, rekening of overzicht. \
Haal de gegevens eruit die nodig zijn om het in een lijst voor de aangifte te zetten.

- kind: income voor inkomen: een jaaropgave van een werkgever of uitkeringsinstantie, of een \
winst-en-verliesrekening (resultatenrekening) van een eigen onderneming of ZZP; pension voor lijfrente, pensioenbeleggen, banksparen voor pensioen of een UPO; \
gift voor een gift of donatie aan een goed doel; care voor zorgkosten (tandarts, hulpmiddelen, \
medicijnen) die de klant zelf betaalde; home voor hypotheek (jaaropgave) en WOZ-beschikking; \
bank voor bezit en schulden in box 3: jaaroverzichten van bank-, spaar- en beleggingsrekeningen \
en van schulden zoals een studieschuld bij DUO; other voor de rest.
- Bij kind income: income is salary of business. Loon: amount is het fiscaal loon ("loon voor \
de loonheffing", "fiscaal loon" of "loon LB/PH"), niet het bruto salaris; wageTax is de \
ingehouden loonheffing; laborCredit de verrekende arbeidskorting; taxCredit of de loonheffingskorting is toegepast. Onderneming: revenue \
is de totale omzet en costs de totale kosten, allebei zonder btw; amount is het resultaat \
(omzet min kosten). Bij een ander kind zijn deze velden null.
- title: kort en herkenbaar, in het Nederlands, zonder bedrijfsnaam (die gaat in counterparty).
- amount: het bedrag dat voor de aangifte telt. Lijfrente: de inleg (premie) in dat jaar. \
Gift: het gegeven bedrag. Zorgkosten: wat de klant zelf betaalde. Hypotheek: de betaalde rente. \
WOZ: de WOZ-waarde. Bank, beleggen of schuld: het saldo, de waarde of de schuld op 1 januari \
van het belastingjaar (de beginstand). Niet duidelijk: null.
- date: de datum van de betaling of van het stuk. year: het jaar waarover het stuk gaat \
(een jaaropgave over 2026 die in februari 2027 is verstuurd, gaat over 2026).
- Bij kind bank: asset, rekeningnummer, de stand op 31 december (endValue), ingehouden \
Nederlandse dividendbelasting, buitenlandse bronbelasting, dividend, rente, stortingen en opnames, \
voor zover ze op het stuk staan. Een jaaroverzicht toont vaak de begin- en eindstand: de \
beginstand is amount, de eindstand endValue. Bij een ander kind zijn al deze velden null.
- Bij kind gift: anbi, rsin, en bij een periodieke gift de soort akte, het transactienummer, \
de ingangsdatum en de looptijd. Bij een ander kind zijn deze velden null.
- notes: hoogstens 2 korte zinnen die later handig zijn en nergens anders passen. Geen \
gegevens die al in een ander veld staan.

Verzin niets: wat er niet staat, wordt null."""


def _als_beeld(data: bytes, soort: str) -> list:
    if soort == "application/pdf":
        blok = {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": base64.b64encode(data).decode()}}
    else:
        if len(data) > MAX_FOTO:
            raise HTTPException(status_code=422, detail="Deze foto is te groot om te laten lezen (meer dan 5 MB)")
        blok = {"type": "image", "source": {"type": "base64", "media_type": soort, "data": base64.b64encode(data).decode()}}
    return [blok, {"type": "text", "text": "Lees dit stuk."}]


def lees_stuk(data: bytes, soort: str) -> dict:
    """PDF of foto → gegevens voor het formulier (zelfde veldnamen als modellen.TaxItemWrite, plus year)."""
    if soort == "application/pdf":
        paginas = lees_pdf(data)
        if is_scan(paginas):
            if len(paginas) > MAX_SCAN_PAGINAS:
                raise HTTPException(status_code=422, detail=f"Dit document is gescand en langer dan {MAX_SCAN_PAGINAS} pagina's")
            inhoud = _als_beeld(data, soort)
        else:
            tekst = "\n\n".join(f"=== Pagina {n} ===\n{p}" for n, p in enumerate(paginas[:MAX_PAGINAS], start=1))
            inhoud = f"<document>\n{tekst[:MAX_TEKENS]}\n</document>"
    else:
        inhoud = _als_beeld(data, soort)

    g = vraag_claude(INSTRUCTIE, inhoud, StukGegevens, "dit stuk", max_tokens=3000)

    def schoon(tekst, lengte):
        return (tekst or "").strip()[:lengte] or None

    def centen(euro):
        return round(euro * 100) if euro is not None and euro >= 0 else None

    box3 = None
    if g.kind == "bank":
        box3 = {
            "accountNumber": schoon(g.accountNumber, 40),
            **{v: centen(getattr(g, v)) for v in ("endValue", "dividendTaxNl", "foreignTax", "dividends", "interest", "deposits", "withdrawals")},
        }
    wage = business = None
    income = (g.income or "salary") if g.kind == "income" else None
    if income == "salary":
        wage = {"wageTax": centen(g.wageTax), "laborCredit": centen(g.laborCredit), "taxCredit": g.taxCredit}
    elif income == "business":
        business = {"revenue": centen(g.revenue), "costs": centen(g.costs)}
    gift = None
    if g.kind == "gift":
        gift = {"anbi": g.anbi, "rsin": schoon(g.rsin, 20)}
        if g.periodic:
            gift.update({
                "deed": g.deed, "deedNumber": schoon(g.deedNumber, 40), "deedStart": als_iso(g.deedStart),
                "deedYears": g.deedYears if g.deedYears and 1 <= g.deedYears <= 99 else None,
            })

    return {
        "kind": g.kind,
        "title": schoon(g.title, 100) or "Document",
        "counterparty": schoon(g.counterparty, 100),
        "amount": round(g.amount * 100) if g.amount is not None and g.amount >= 0 else None,
        "date": als_iso(g.date),
        "year": g.year if g.year and 2000 <= g.year <= 2100 else None,
        "periodic": bool(g.periodic and g.kind == "gift"),
        "notes": schoon(g.notes, 400),
        "asset": (g.asset or "bank") if g.kind == "bank" else None,
        "box3": box3,
        "gift": gift,
        "income": income,
        "wage": wage,
        "business": business,
    }
