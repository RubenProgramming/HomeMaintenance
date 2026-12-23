"""Een document (PDF) lezen en er met Claude gegevens uit halen. Voor alle modules hetzelfde.

De instructie en het antwoordformaat staan in de module zelf (handleiding, polis, arbeidscontract, stukken).
"""
import os
import re
from datetime import date

import pypdfium2
from fastapi import HTTPException
from pydantic import BaseModel

MAX_SCAN_PAGINAS = 100              # gescande PDF (zonder tekst): zoveel pagina's mag Claude als beeld lezen
MAX_PAGINAS = 40          # polisblad en voorwaarden: de gegevens staan vrijwel altijd vooraan
MAX_TEKENS = 150_000      # ruim genoeg voor 40 pagina's, en de kosten blijven een paar cent
MODEL = os.environ.get("HANDLEIDING_MODEL", "claude-sonnet-5-5")


# ---------- PDF lezen ----------

# pdfium geeft een afgebroken woord als U+FFFE gevolgd door een regeleinde
ZACHT = chr(0xFFFE)
WIN_EINDE = chr(13) + chr(10)
NIEUWE_REGEL = chr(10)
AFBREEK = ZACHT + r"\r?\n"


def lees_pdf(data: bytes) -> list[str]:
    """Tekst per pagina. Een gescande PDF geeft (bijna) lege pagina's."""
    if not data.startswith(b"%PDF-"):
        raise HTTPException(status_code=422, detail="Dit is geen PDF-bestand")
    # pdfium (de PDF-lezer van Chrome): tien keer sneller dan pure Python bij dikke handleidingen
    try:
        pdf = pypdfium2.PdfDocument(data)
    except pypdfium2.PdfiumError:
        raise HTTPException(status_code=422, detail="Deze PDF kan niet worden gelezen (beveiligd of beschadigd)")
    try:
        paginas = []
        for i in range(len(pdf)):
            tekst = pdf[i].get_textpage().get_text_range()
            # Afgebroken woorden aan elkaar ("tuinslangsys-teem") en Windows-regeleinden weg
            tekst = re.sub(AFBREEK, "", tekst).replace(ZACHT, "").replace(WIN_EINDE, NIEUWE_REGEL)
            paginas.append(tekst.strip())
        return paginas
    finally:
        pdf.close()


def is_scan(paginas: list[str]) -> bool:
    return sum(len(p) for p in paginas) < 100 * max(len(paginas), 1)


# ---------- Vraag aan Claude ----------

def als_iso(tekst: str | None) -> str | None:
    """'2027-01-01' → '2027-01-01T00:00:00Z' (zoals de app datums stuurt); onzin → None."""
    if not tekst:
        return None
    try:
        return f"{date.fromisoformat(tekst.strip()[:10]).isoformat()}T00:00:00Z"
    except ValueError:
        return None


def vraag_claude(instructie: str, inhoud, uitvoer: type[BaseModel], wat: str, max_tokens: int = 16000):
    """Eén vraag aan Claude met een vast antwoordformaat (uitvoer). Fouten worden nette meldingen
    voor de app. wat: waar het over gaat, voor in de foutmelding ("deze handleiding")."""
    sleutel = os.environ.get("ANTHROPIC_API_KEY")
    if not sleutel:
        raise HTTPException(status_code=503, detail="AI staat nog niet aan: ANTHROPIC_API_KEY ontbreekt op de server")

    import anthropic  # pas hier: de rest van de app werkt ook zonder

    client = anthropic.Anthropic(api_key=sleutel, max_retries=2)
    try:
        antwoord = client.beta.messages.parse(
            model=MODEL,
            max_tokens=max_tokens,
            system=instructie,
            messages=[{"role": "user", "content": inhoud}],
            output_format=uitvoer,
            output_config={"effort": "medium"},
            # Weigert het model onterecht (komt zelden voor), dan neemt een ander model het over
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.AuthenticationError:
        raise HTTPException(status_code=503, detail="De API-sleutel voor Claude klopt niet")
    except anthropic.PermissionDeniedError:
        raise HTTPException(status_code=503, detail="Geen toegang tot Claude met deze API-sleutel (tegoed op?)")
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="Even te druk bij Claude, probeer het zo nog eens")
    except anthropic.BadRequestError as fout:
        if "credit" in str(fout).lower():
            raise HTTPException(status_code=503, detail="Het tegoed voor Claude is op (Claude Console → Billing)")
        raise HTTPException(status_code=502, detail=f"Claude kon {wat} niet verwerken")
    except anthropic.APIConnectionError:
        raise HTTPException(status_code=502, detail="Claude is niet bereikbaar")
    except anthropic.APIStatusError:
        raise HTTPException(status_code=502, detail="Claude gaf een fout, probeer het later nog eens")

    if antwoord.stop_reason == "refusal":
        raise HTTPException(status_code=502, detail=f"Claude wilde {wat} niet verwerken")
    if antwoord.stop_reason == "max_tokens" or antwoord.parsed_output is None:
        raise HTTPException(status_code=502, detail="Het antwoord van Claude was onvolledig, probeer het nog eens")
    return antwoord.parsed_output
