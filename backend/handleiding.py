"""Handleidingen: PDF inlezen, het Nederlandse (of Engelse) deel vinden, ophalen via een link,
en Claude het onderhoud eruit laten halen.

De routes staan in routers/handleiding.py; hier staat alleen het werk zelf.
"""
import base64
import ipaddress
import os
import re
import socket
from typing import Literal
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field
import pypdfium2

MAX_BYTES = 30 * 1024 * 1024        # Cloud Run neemt verzoeken tot 32 MB aan
MAX_SCAN_PAGINAS = 100              # gescande PDF (zonder tekst): zoveel pagina's mag Claude als beeld lezen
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


def verwijder_bestand(file_id):
    """PDF uit GridFS halen; al weg is ook goed."""
    from database import handleidingen
    from gridfs.errors import NoFile
    try:
        handleidingen.delete(file_id)
    except NoFile:
        pass


# ---------- Welke taal staat waar? ----------
# Handleidingen van bijv. Lidl of IKEA bevatten tien talen achter elkaar. We zoeken het
# Nederlandse deel; is dat er niet, dan het Engelse. Per pagina tellen we kleine, veelvoorkomende
# woorden ("het", "van", "niet"): die verraden de taal veel betrouwbaarder dan vakwoorden.

STOPWOORDEN = {
    # Alleen woorden die typisch zijn voor één taal ("de" en "en" komen ook in het Spaans voor)
    "nl": set("het een van niet dat met voor zijn worden wordt uw apparaat bij als aan dan ook moet naar deze wanneer geen".split()),
    "en": set("the and of to with for not this that you your device are it can must when be from should".split()),
    # De andere talen tellen we alleen om ze te herkennen en over te slaan
    "de": set("der die das und nicht mit für sie ein eine werden zu den von auf bei sich oder gerät wird".split()),
    "fr": set("le la les et des est pas pour une avec vous dans sur ne appareil du au ou être".split()),
    "es": set("el la los las y del para con por una no se su aparato al está puede".split()),
    "it": set("il la di che non per con una sono del della apparecchio gli può".split()),
    "da": set("og at det til ikke med af på er som kan apparatet skal ved eller".split()),
    "pl": set("i w nie na się z do jest to urządzenie lub przez może".split()),
    "cs": set("a v se na je nebo do pro s že přístroj lze".split()),
    "hu": set("a az és nem hogy van egy ha készülék vagy meg csak".split()),
}


def taal_van(tekst: str) -> str | None:
    woorden = re.findall(r"[a-zà-ÿ]+", tekst.lower())
    telling = {taal: sum(w in lijst for w in woorden) for taal, lijst in STOPWOORDEN.items()}
    beste = max(telling, key=telling.get)
    # Te weinig tekst (plaatjes, inhoudsopgave) of geen duidelijke winnaar: onbekend
    if telling[beste] < 12 or telling[beste] < 2 * sorted(telling.values())[-2]:
        return None
    return beste


def zoek_deel(paginas: list[str]) -> tuple[str | None, int, int]:
    """(taal, eerste, laatste) als paginanummers vanaf 1. Taal None = geen Nederlands of Engels gevonden:
    dan gebruiken we alles."""
    talen = [taal_van(p) for p in paginas]
    for gezocht in ("nl", "en"):
        beste = None
        start = None
        laatst_gezien = None
        for i, taal in enumerate(talen + ["einde"]):
            if taal == gezocht:
                if start is None:
                    start = i
                laatst_gezien = i
            # Een paar pagina's zonder taal (plaatjes) onderbreken een deel niet; een andere taal wel
            elif start is not None and (taal is not None or i - laatst_gezien > 3):
                if beste is None or laatst_gezien - start > beste[1] - beste[0]:
                    beste = (start, laatst_gezien)
                start = None
                if taal == gezocht:
                    start = laatst_gezien = i
        if beste:
            eerste, laatste = beste
            # Een pagina zonder taal ervoor of erna (titelpagina, tabel) hoort er waarschijnlijk bij
            if eerste > 0 and talen[eerste - 1] is None:
                eerste -= 1
            if laatste < len(talen) - 1 and talen[laatste + 1] is None:
                laatste += 1
            return gezocht, eerste + 1, laatste + 1
    return None, 1, len(paginas)


def is_scan(paginas: list[str]) -> bool:
    return sum(len(p) for p in paginas) < 100 * max(len(paginas), 1)


# ---------- Ophalen via een link ----------

def _veilig_adres(url: str):
    """Alleen gewone websites: geen adressen binnen het eigen netwerk of de cloud (bijv. 169.254.x.x)."""
    deel = urlparse(url)
    if deel.scheme not in ("http", "https") or not deel.hostname:
        raise HTTPException(status_code=422, detail="Gebruik een link die begint met http:// of https://")
    try:
        adressen = {info[4][0] for info in socket.getaddrinfo(deel.hostname, None)}
    except socket.gaierror:
        raise HTTPException(status_code=422, detail=f"Website {deel.hostname} niet gevonden")
    for adres in adressen:
        ip = ipaddress.ip_address(adres.split("%")[0])
        if not ip.is_global:
            raise HTTPException(status_code=422, detail="Dit adres is niet toegestaan")


def _download(client: httpx.Client, url: str) -> tuple[bytes, str, str]:
    """(inhoud, content-type, uiteindelijke url). Volgt doorverwijzingen zelf, zodat elke stap gecontroleerd wordt."""
    for _ in range(6):
        _veilig_adres(url)
        with client.stream("GET", url) as antwoord:
            if antwoord.is_redirect:
                url = urljoin(url, antwoord.headers["location"])
                continue
            if antwoord.status_code >= 400:
                raise HTTPException(status_code=422, detail=f"De website gaf fout {antwoord.status_code}")
            data = bytearray()
            for stuk in antwoord.iter_bytes():
                data += stuk
                if len(data) > MAX_BYTES:
                    raise HTTPException(status_code=413, detail="Dit bestand is groter dan 30 MB")
            return bytes(data), antwoord.headers.get("content-type", ""), url
    raise HTTPException(status_code=422, detail="Te veel doorverwijzingen")


def _beste_pdf_link(html: str, basis: str) -> str | None:
    links = []
    for href, tekst in re.findall(r"<a\b[^>]*href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", html, re.I | re.S):
        if ".pdf" in href.lower():
            links.append((urljoin(basis, href), re.sub(r"<[^>]+>", " ", tekst).lower()))
    if not links:
        return None
    # Liefst de Nederlandse handleiding, dan iets dat op een handleiding lijkt
    def score(link):
        url, tekst = link
        samen = url.lower() + " " + tekst
        return (("nl" in re.findall(r"[a-z]+", samen) or "nederlands" in samen) * 2
                + any(w in samen for w in ("handleiding", "gebruiksaanwijzing", "manual", "instructions")))
    return max(links, key=score)[0]


def haal_pdf(url: str) -> tuple[bytes, str]:
    """De PDF achter een link: een directe PDF-link, of een webpagina met een link naar de PDF."""
    with httpx.Client(timeout=30, follow_redirects=False, headers={"User-Agent": "Mozilla/5.0 (onderhoud-app)"}) as client:
        try:
            data, soort, eind_url = _download(client, url)
            if not data.startswith(b"%PDF-"):
                if "html" not in soort:
                    raise HTTPException(status_code=422, detail="Achter deze link staat geen PDF")
                pdf_url = _beste_pdf_link(data.decode("utf-8", errors="replace"), eind_url)
                if not pdf_url:
                    raise HTTPException(status_code=422, detail="Op deze pagina staat geen PDF. Download de handleiding en upload het bestand.")
                data, _, eind_url = _download(client, pdf_url)
                if not data.startswith(b"%PDF-"):
                    raise HTTPException(status_code=422, detail="De link op deze pagina geeft geen PDF. Download de handleiding en upload het bestand.")
        except httpx.HTTPError:
            raise HTTPException(status_code=422, detail="De website reageert niet")
    naam = os.path.basename(urlparse(eind_url).path) or "handleiding.pdf"
    return data, naam


# ---------- Onderhoud eruit halen met Claude ----------

class Voorstel(BaseModel):
    title: str = Field(description="Korte titel in het Nederlands, bijv. 'Luchtfilter reinigen'")
    every: int = Field(description="Hoe vaak: het getal")
    unit: Literal["days", "weeks", "months", "years"]
    intervalFromManual: bool = Field(description="true als de handleiding dit interval zelf noemt")
    steps: list[str] = Field(description="Wat er precies moet gebeuren, één handeling per stap, in volgorde")
    page: int = Field(description="PDF-paginanummer waar deze taak staat")
    condition: str | None = Field(description="Alleen als de taak niet altijd geldt, bijv. 'Alleen als je de afvoerslang gebruikt'")


class Spec(BaseModel):
    label: str = Field(description="Naam van de specificatie in het Nederlands, bijv. 'Vermogen'")
    value: str = Field(description="Waarde met eenheid, bijv. '250 W'")


class Voorstellen(BaseModel):
    tasks: list[Voorstel]
    brand: str | None = Field(description="Merk van het apparaat, of null")
    model: str | None = Field(description="Typenummer/model van het apparaat, of null")
    specs: list[Spec] = Field(description="De belangrijkste technische gegevens, hoogstens 12")


INSTRUCTIE = """Je leest de gebruiksaanwijzing van een apparaat in huis. Haal er het terugkerende \
onderhoud uit dat de eigenaar zelf moet doen, zodat het in een onderhoudsapp kan.

Wat telt:
- Alleen onderhoud dat echt in de tekst staat: reinigen, controleren, vervangen, legen, ontkalken, \
bijvullen, testen, voor de winter opbergen.
- Niet: eenmalige installatie, dagelijkse bediening, probleemoplossing, afvoeren, garantie.
- Noemt de handleiding hetzelfde onderhoud op meerdere plekken, maak er één taak van.

Per taak:
- title: kort, in het Nederlands, zoals "Luchtfilter reinigen" of "Afvoerslang controleren".
- steps: wat er precies moet gebeuren, in de volgorde van de handleiding. Eén handeling per stap, \
kort en in gewone woorden, in het Nederlands, ook als de handleiding Engels is. Blijf dicht bij de \
handleiding en verzin niets. Neem veiligheidshandelingen ("Stekker uit het stopcontact halen") op als \
stap waar de handleiding ze noemt, en belangrijke waarschuwingen als korte stap ("Niet in de vaatwasser").
- every/unit: het interval uit de handleiding ("om de 2 weken" = 2 weeks), dan intervalFromManual true. \
Noemt de handleiding geen interval ("regelmatig", "zo nodig"), kies dan een redelijk interval voor \
een gewoon huishouden en zet intervalFromManual op false.
  Noemt de handleiding een bereik ("elke 1 tot 3 maanden", "om de 2-4 weken"), neem dan altijd het langste interval (3 maanden, 4 weken): de eigenaar kan het zelf korter zetten.
- page: het PDF-paginanummer uit de markering "=== PDF-pagina N ===" boven de tekst waar de taak staat \
(niet het paginanummer dat in de tekst zelf gedrukt staat).
- condition: alleen invullen als de taak niet altijd geldt, anders null.

Staat er geen onderhoud in, geef dan een lege lijst.

Haal ook de gegevens van het apparaat zelf eruit, alleen als ze in de handleiding staan:
- brand: het merk, model: het typenummer zoals op het typeplaatje (bijv. "TLE 200 B3"). Anders null.
- specs: de belangrijkste technische gegevens die handig zijn voor onderhoud of onderdelen, hoogstens 12, met een korte Nederlandse naam en de waarde met eenheid (bijv. "Vermogen": "250 W", "Inhoud waterreservoir": "4 l", "Koudemiddel": "R290, 55 g"). Geen veiligheidsnormen, certificaten of adressen."""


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


def stel_voor(apparaat: dict, paginas: list[str], deel: tuple[int, int], pdf: bytes | None) -> dict:
    """Vraag Claude om onderhoudstaken. pdf: alleen bij een gescande handleiding (dan leest Claude de beelden)."""
    over = " ".join(filter(None, [apparaat.get("name"), apparaat.get("brand"), apparaat.get("model")]))
    if pdf is not None:
        inhoud = [
            {"type": "document", "source": {"type": "base64", "media_type": "application/pdf",
                                            "data": base64.b64encode(pdf).decode()}},
            {"type": "text", "text": f"Apparaat: {over}\nDit is een gescande handleiding. "
                                     "Gebruik als paginanummer de positie van de pagina in de PDF (de eerste is 1)."},
        ]
    else:
        eerste, laatste = deel
        tekst = "\n\n".join(f"=== PDF-pagina {n} ===\n{paginas[n - 1]}" for n in range(eerste, laatste + 1))
        inhoud = f"Apparaat: {over}\n\n<handleiding>\n{tekst}\n</handleiding>"

    resultaat = vraag_claude(INSTRUCTIE, inhoud, Voorstellen, "deze handleiding")
    totaal = len(paginas)
    uit = []
    for t in resultaat.tasks:
        stappen = [s.strip() for s in t.steps if s and s.strip()]
        if not t.title.strip() or t.every < 1:
            continue
        uit.append({
            "title": t.title.strip()[:120],
            "every": t.every,
            "unit": t.unit,
            "intervalFromManual": t.intervalFromManual,
            "steps": stappen,
            "page": t.page if 1 <= t.page <= totaal else None,
            "condition": (t.condition or "").strip() or None,
        })
    specs = {}
    for spec in resultaat.specs[:12]:
        label, waarde = spec.label.strip()[:60], spec.value.strip()[:120]
        if label and waarde and label not in specs:
            specs[label] = waarde
    return {
        "tasks": uit,
        "brand": (resultaat.brand or "").strip()[:80] or None,
        "model": (resultaat.model or "").strip()[:80] or None,
        "specs": specs,
    }
