"""Gegevens uit een arbeidscontract (PDF) halen met Claude, om het formulier in te vullen.

Zelfde aanpak als bij een polis (modules/lasten/polis.py). Er wordt niets opgeslagen: jij controleert eerst.
"""
import base64
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

from kern.claude import (
    MAX_PAGINAS,
    MAX_SCAN_PAGINAS,
    MAX_TEKENS,
    als_iso,
    is_scan,
    lees_pdf,
    vraag_claude,
)


class ContractGegevens(BaseModel):
    employer: str | None = Field(description="Naam van de werkgever, of null")
    since: str | None = Field(description="Ingangsdatum van dit contract of deze loonsverhoging als JJJJ-MM-DD, of null")
    until: str | None = Field(description="Einddatum als JJJJ-MM-DD bij een contract voor bepaalde tijd, anders null")
    startDate: str | None = Field(description="Datum in dienst als JJJJ-MM-DD, alleen als die eerder is dan since, anders null")
    salary: float | None = Field(description="Bruto loon per periode in euro's, zonder vakantiegeld en toeslagen, of null")
    per: Literal["month", "4weeks"] | None = Field(description="Of het loon per maand of per 4 weken is, of null")
    hours: float | None = Field(description="Uren per week, of null")
    holidayPct: float | None = Field(description="Percentage vakantiegeld, bijv. 8, of null")
    holidayMonth: int | None = Field(description="Maand waarin het vakantiegeld wordt betaald (1-12), of null")
    holidayMonthly: bool = Field(description="True als het vakantiegeld elke loonperiode samen met het loon wordt uitbetaald")
    yearEndPct: float | None = Field(description="Vaste eindejaarsuitkering of 13e maand als percentage van het jaarloon, of null")
    pension: float | None = Field(description="Eigen bijdrage van de werknemer aan het pensioen in euro's per loonperiode, of null")
    notes: str | None = Field(description="Hoogstens 3 korte zinnen: bonusregeling, auto van de zaak, bijzonderheden")


INSTRUCTIE = """Je leest een Nederlands arbeidscontract, een verlenging of een brief over een \
loonsverhoging. Haal de gegevens eruit die nodig zijn om het jaarloon te berekenen.

- salary: het bruto loon dat bij deze uren hoort, zonder vakantiegeld en toeslagen. Staat er een \
voltijdsloon en een deeltijdloon, neem het deeltijdloon. Staat er alleen een loon per uur of per \
jaar, of een bedrag inclusief vakantiegeld: null, en zet dat bedrag in notes.
- since: vanaf wanneer dit loon geldt. until: alleen bij bepaalde tijd, de laatste dag van het contract.
- holidayPct: alleen als het er staat. holidayMonthly: true als het vakantiegeld elke periode wordt uitbetaald.
- yearEndPct: een vaste 13e maand is 8.33. Een bonus die niet vaststaat hoort in notes, niet hier.
- pension: alleen een bedrag dat de werknemer zelf betaalt. Staat er een percentage: null, en zet het in notes.
- notes: hoogstens 3 korte zinnen, geen gegevens die al in een ander veld staan. Nooit een BSN, \
geboortedatum, adres of rekeningnummer.

Verzin niets: wat er niet staat, wordt null."""


def lees_arbeidscontract(data: bytes) -> dict:
    """PDF → gegevens voor het formulier (veldnamen als modellen.LoonContractWrite, plus employer, startDate en notes)."""
    paginas = lees_pdf(data)
    if is_scan(paginas):
        if len(paginas) > MAX_SCAN_PAGINAS:
            raise HTTPException(status_code=422, detail=f"Dit document is gescand en langer dan {MAX_SCAN_PAGINAS} pagina's")
        inhoud = [
            {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": base64.b64encode(data).decode()}},
            {"type": "text", "text": "Dit is een gescand document."},
        ]
    else:
        tekst = "\n\n".join(paginas[:MAX_PAGINAS])
        inhoud = f"<document>\n{tekst[:MAX_TEKENS]}\n</document>"
    return naar_formulier(vraag_claude(INSTRUCTIE, inhoud, ContractGegevens, "dit contract", max_tokens=3000))


def naar_formulier(g: ContractGegevens) -> dict:
    """Wat Claude las → schone waarden (centen, geldige datums en percentages)."""
    def centen(euro):
        return round(euro * 100) if euro is not None and euro >= 0 else None

    def binnen(getal, laagst, hoogst):
        return getal if getal is not None and laagst <= getal <= hoogst else None

    def schoon(tekst, lengte):
        return (tekst or "").strip()[:lengte] or None

    return {
        "employer": schoon(g.employer, 80),
        "since": als_iso(g.since),
        "until": als_iso(g.until),
        "startDate": als_iso(g.startDate),
        "salary": centen(g.salary),
        "per": g.per or "month",
        "hours": binnen(g.hours, 0.5, 80),
        "holidayPct": binnen(g.holidayPct, 0, 100),
        "holidayMonth": binnen(g.holidayMonth, 1, 12),
        "holidayMonthly": g.holidayMonthly,
        "yearEndPct": binnen(g.yearEndPct, 0, 100),
        "pension": centen(g.pension),
        "notes": schoon(g.notes, 600),
    }
