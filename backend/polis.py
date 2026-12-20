"""Gegevens uit een polis of contract (PDF) halen met Claude, om het formulier in te vullen.

Zelfde aanpak als bij een handleiding (handleiding.py): de tekst uit de PDF, of bij een scan
de PDF zelf, en Claude geeft een vast antwoordformaat terug. Er wordt niets opgeslagen: de app
toont het ingevulde formulier en jij controleert het voordat je opslaat.
"""
import base64
from datetime import date
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from database import contract_categories_col
from handleiding import MAX_SCAN_PAGINAS, is_scan, lees_pdf, vraag_claude

MAX_PAGINAS = 40          # polisblad en voorwaarden: de gegevens staan vrijwel altijd vooraan
MAX_TEKENS = 150_000      # ruim genoeg voor 40 pagina's, en de kosten blijven een paar cent


class PolisBedrag(BaseModel):
    amount: float = Field(description="Het bedrag in euro's, bijv. 142.95")
    per: Literal["month", "quarter", "year"]
    since: str | None = Field(description="Ingangsdatum van dit bedrag als JJJJ-MM-DD, of null")


class PolisGegevens(BaseModel):
    kind: Literal["contract", "insurance", "subscription"]
    name: str = Field(description="Korte Nederlandse naam voor in een overzicht, bijv. 'Inboedelverzekering' of 'Energiecontract'")
    provider: str | None = Field(description="Naam van het bedrijf, bijv. 'Centraal Beheer', of null")
    reference: str | None = Field(description="Polis-, klant- of contractnummer, of null")
    category: str | None = Field(description="Precies een naam uit de lijst met categorieën in de instructie, of null")
    price: PolisBedrag | None = Field(description="Wat de klant betaalt (premie, termijnbedrag of voorschot), of null")
    startDate: str | None = Field(description="Ingangsdatum als JJJJ-MM-DD, of null")
    endDate: str | None = Field(description="Einddatum of eerstvolgende verlengdatum als JJJJ-MM-DD, of null")
    renewal: Literal["ends", "renews", "monthly"] | None
    renewEvery: int | None
    renewUnit: Literal["months", "years"] | None
    noticeEvery: int | None
    noticeUnit: Literal["days", "weeks", "months"] | None
    notes: str | None = Field(description="Hoogstens 3 korte zinnen: wat er gedekt of inbegrepen is, eigen risico, bijzonderheden")
    page: int | None = Field(description="PDF-paginanummer waar het bedrag of de looptijd staat, of null")


INSTRUCTIE = """Je leest een polis, contract of abonnementsbevestiging van een Nederlands huishouden. \
Haal de gegevens eruit die nodig zijn om de vaste lasten bij te houden.

- kind: insurance voor een verzekering (ook zorgverzekering), subscription voor een abonnement \
(streaming, sportschool, krant, software), contract voor de rest (energie, water, internet, huur, lease).
- name: kort en herkenbaar, in het Nederlands. Niet de bedrijfsnaam, die gaat in provider.
- category: kies de best passende uit deze lijst (de categorieën van de klant): {categorieen}. \
Neem de naam precies over. Bijvoorbeeld, als ze in de lijst staan: zorgverzekering = Zorg; \
inboedel-, opstal-, aansprakelijkheids- en reisverzekering = Verzekeringen; autoverzekering = Vervoer. \
Past er geen: null.
- price: het bedrag dat de klant betaalt, inclusief btw en kortingen, met hoe vaak (per maand, \
kwartaal of jaar). Bij energie het termijnbedrag of voorschot. Staan er meerdere bedragen \
(per dekking), neem dan het totaal. Geen bedrag gevonden: null.
- Datums als JJJJ-MM-DD. Alleen invullen als ze er echt staan.
- renewal: ends als het contract op de einddatum stopt; renews als het stilzwijgend verlengd wordt \
(vul dan renewEvery/renewUnit in, meestal 1 years); monthly als het na de eerste periode per maand \
opzegbaar is of geen einddatum heeft. Niet te zien: null.
- noticeEvery/noticeUnit: de opzegtermijn ("1 maand opzegtermijn" = 1 months). Niet genoemd: null.
- notes: hoogstens 3 korte zinnen die later handig zijn, zoals wat er gedekt is of het eigen risico. \
Geen gegevens die al in een ander veld staan.
- page: het PDF-paginanummer uit de markering "=== PDF-pagina N ===" waar het bedrag of de looptijd staat.

Verzin niets: wat er niet staat, wordt null."""


def _datum(tekst: str | None) -> str | None:
    """'2027-01-01' → '2027-01-01T00:00:00Z' (zoals de app datums stuurt); onzin → None."""
    if not tekst:
        return None
    try:
        return f"{date.fromisoformat(tekst.strip()[:10]).isoformat()}T00:00:00Z"
    except ValueError:
        return None


def lees_polis(data: bytes) -> dict:
    """PDF → gegevens voor het contractformulier (zelfde veldnamen als models.ContractWrite)."""
    paginas = lees_pdf(data)
    if is_scan(paginas):
        if len(paginas) > MAX_SCAN_PAGINAS:
            raise HTTPException(status_code=422, detail=f"Dit document is gescand en langer dan {MAX_SCAN_PAGINAS} pagina's")
        inhoud = [
            {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": base64.b64encode(data).decode()}},
            {"type": "text", "text": "Dit is een gescand document. Gebruik als paginanummer de positie van de pagina in de PDF (de eerste is 1)."},
        ]
    else:
        tekst = "\n\n".join(f"=== PDF-pagina {n} ===\n{p}" for n, p in enumerate(paginas[:MAX_PAGINAS], start=1))
        inhoud = f"<document>\n{tekst[:MAX_TEKENS]}\n</document>"

    # De categorieën zoals je ze in Instellingen beheert (hernoemd of eigen namen tellen mee)
    namen = [c["name"] for c in contract_categories_col.find().sort("order", 1)]
    instructie = INSTRUCTIE.replace("{categorieen}", "; ".join(namen) or "(geen)")
    g = vraag_claude(instructie, inhoud, PolisGegevens, "dit document", max_tokens=4000)
    # Alleen een bestaande categorie, in de schrijfwijze van de lijst
    categorie = next((n for n in namen if g.category and n.lower() == g.category.strip().lower()), None)

    def schoon(tekst, lengte):
        return (tekst or "").strip()[:lengte] or None

    prijs = None
    if g.price and g.price.amount >= 0:
        prijs = {"amount": round(g.price.amount * 100), "per": g.price.per, "since": _datum(g.price.since) or _datum(g.startDate)}
    renewal = g.renewal
    eind = _datum(g.endDate)
    if renewal in ("ends", "renews") and not eind:
        renewal = "monthly"  # zonder einddatum kan de app er niets mee
    return {
        "kind": g.kind,
        "name": schoon(g.name, 80) or "Contract",
        "provider": schoon(g.provider, 80),
        "reference": schoon(g.reference, 80),
        "category": categorie,
        "prices": [prijs] if prijs else [],
        "startDate": _datum(g.startDate),
        "endDate": eind,
        "renewal": renewal or "monthly",
        "renewEvery": g.renewEvery if renewal == "renews" and g.renewEvery and g.renewEvery > 0 else None,
        "renewUnit": g.renewUnit if renewal == "renews" else None,
        "noticeEvery": g.noticeEvery if g.noticeEvery and g.noticeUnit and g.noticeEvery > 0 else None,
        "noticeUnit": g.noticeUnit if g.noticeEvery and g.noticeUnit and g.noticeEvery > 0 else None,
        "notes": schoon(g.notes, 600),
        "page": g.page if g.page and 1 <= g.page <= len(paginas) else None,
    }
