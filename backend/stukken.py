"""Gegevens uit een stuk voor de belasting halen met Claude (jaaropgave, kwitantie, rekening).

Zelfde aanpak als bij een polis (polis.py): de tekst uit de PDF, of de PDF of foto zelf als beeld,
en Claude geeft een vast antwoordformaat terug. De app vult er het formulier mee in; jij
controleert het voordat je opslaat.
"""
import base64
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from handleiding import MAX_SCAN_PAGINAS, is_scan, lees_pdf, vraag_claude
from polis import _datum

MAX_PAGINAS = 20
MAX_TEKENS = 80_000
MAX_FOTO = 5 * 1024 * 1024   # Claude neemt foto's tot 5 MB (de app verkleint ze al bij het uploaden)


class StukGegevens(BaseModel):
    kind: Literal["pension", "gift", "care", "home", "bank", "other"]
    title: str = Field(description="Korte Nederlandse omschrijving, bijv. 'Jaaropgave lijfrente' of 'Gift'")
    counterparty: str | None = Field(description="Wie het stuk stuurt of wie het geld ontving: aanbieder, goed doel, bank, zorgverlener; of null")
    amount: float | None = Field(description="Het bedrag in euro's dat voor de aangifte telt, bijv. 1250.00; of null")
    date: str | None = Field(description="Datum van de betaling of het stuk als JJJJ-MM-DD, of null")
    year: int | None = Field(description="Het belastingjaar waarover het stuk gaat, of null")
    periodic: bool = Field(description="True als het om een periodieke gift gaat (vastgelegd voor minstens 5 jaar)")
    notes: str | None = Field(description="Hoogstens 2 korte zinnen die bij de aangifte handig zijn, bijv. een tweede bedrag of de stand op 1 januari")


INSTRUCTIE = """Je leest een stuk dat een Nederlands huishouden bewaart voor de aangifte \
inkomstenbelasting: een jaaropgave, kwitantie, betaalbevestiging, rekening of overzicht. \
Haal de gegevens eruit die nodig zijn om het in een lijst voor de aangifte te zetten.

- kind: pension voor lijfrente, pensioenbeleggen, banksparen voor pensioen of een UPO; \
gift voor een gift of donatie aan een goed doel; care voor zorgkosten (tandarts, hulpmiddelen, \
medicijnen) die de klant zelf betaalde; home voor hypotheek (jaaropgave) en WOZ-beschikking; \
bank voor jaaroverzichten van bank-, spaar- en beleggingsrekeningen; other voor de rest.
- title: kort en herkenbaar, in het Nederlands, zonder bedrijfsnaam (die gaat in counterparty).
- amount: het bedrag dat voor de aangifte telt. Lijfrente: de inleg (premie) in dat jaar. \
Gift: het gegeven bedrag. Zorgkosten: wat de klant zelf betaalde. Hypotheek: de betaalde rente. \
WOZ: de WOZ-waarde. Bank of beleggen: het saldo of de waarde op 1 januari. Niet duidelijk: null.
- date: de datum van de betaling of van het stuk. year: het jaar waarover het stuk gaat \
(een jaaropgave over 2026 die in februari 2027 is verstuurd, gaat over 2026).
- notes: hoogstens 2 korte zinnen die later handig zijn, zoals een tweede bedrag (bijv. de \
stand op 31 december) of dat de ontvanger een ANBI is. Geen gegevens die al in een ander veld staan.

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
    """PDF of foto → gegevens voor het formulier (zelfde veldnamen als models.TaxItemWrite, plus year)."""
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

    g = vraag_claude(INSTRUCTIE, inhoud, StukGegevens, "dit stuk", max_tokens=2000)

    def schoon(tekst, lengte):
        return (tekst or "").strip()[:lengte] or None

    return {
        "kind": g.kind,
        "title": schoon(g.title, 100) or "Document",
        "counterparty": schoon(g.counterparty, 100),
        "amount": round(g.amount * 100) if g.amount is not None and g.amount >= 0 else None,
        "date": _datum(g.date),
        "year": g.year if g.year and 2000 <= g.year <= 2100 else None,
        "periodic": bool(g.periodic and g.kind == "gift"),
        "notes": schoon(g.notes, 400),
    }
