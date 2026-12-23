"""Wat een module over zichzelf vertelt. De kern kent van een module alleen dit.

Elke map in modules/ heeft een module.py met MODULE = Module(...). Hij doet mee zodra hij in de
lijst in modules/__init__.py staat. Zie docs/modules.md.
"""
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

from bson import ObjectId
from fastapi import APIRouter

from kern.jaarregels import Jaarregel


@dataclass(frozen=True)
class Melding:
    """Eén pushmelding in de ochtend. aantal: over hoeveel dingen hij gaat (voor de logs). sleutels: wat hierna
    gemeld is en dus niet nog een keer mag komen; kijk vooraf met kern/verstuurd.py wat er al geweest is."""
    bericht: dict                                 # titel, tekst, url, tag
    aantal: int = 1
    sleutels: tuple[str, ...] = ()


@dataclass(frozen=True)
class Post:
    """Een post voor een belastingjaar, van iets in een module. Aangifte (modules/aangifte/bronnen.py) zet hem
    klaar en houdt hem bij; wat je bij Aangifte zelf invult gaat altijd voor."""
    id: ObjectId                                  # van het contract, de baan, ...
    nieuw: dict                                   # waar een nieuwe post mee begint: kind, title, counterparty, ...
    zet: dict = field(default_factory=dict)       # wat de bron blijft volgen, ook als de post er al is
    klaarzetten: bool = True                      # False: geen nieuwe maken, alleen een bestaande bijhouden
    bedrag: int | None = None                     # uitgerekend, in centen
    cijfers: dict | None = None                   # eigen onderneming: omzet en kosten, uitgerekend
    verwacht: int | None = None                   # wat er waarschijnlijk op de jaaropgave staat, alleen om te tonen
    herken: str | None = None                     # zette je zelf al een post met deze naam neer, dan is dat hem


@dataclass(frozen=True)
class Bron:
    """Dingen in een module waar elk jaar een post bij Aangifte bij hoort."""
    soort: str                                    # staat in de post als source.type
    posten: Callable[[int], list[Post]]           # belastingjaar -> de posten
    post_weg: Callable[[ObjectId, int], None]     # je gooide de post van dat jaar weg: zorg dat hij niet terugkomt


@dataclass(frozen=True)
class Leesfunctie:
    """Een vraag die de module kan beantwoorden, voor de AI-agent.

    - uitleg: wanneer je hem gebruikt en wat eruit komt, in gewone taal; de agent kiest hierop
    - functie: alleen lezen, met argumenten die een standaardwaarde hebben of een type (int, str, bool)
    - bedragen gaan eruit in euro's en datums als JJJJ-MM-DD, zie kern/lezen.py
    """
    naam: str
    uitleg: str
    functie: Callable[..., dict]


@dataclass(frozen=True)
class Module:
    naam: str                                     # ook de naam van de map
    titel: str                                    # zoals je hem in de app noemt
    routers: list[APIRouter]
    schemas: dict[str, dict]                      # verzameling -> schema; dit zijn ook meteen de eigen verzamelingen
    klaarzetten: Callable[[], None]               # indexen, bij elke start (mag vaker)
    beginwaarden: Callable[[], None] | None = None  # waar een huishouden mee begint, bij elke start (mag vaker)
    persoonlijk: tuple[str, ...] = ()               # welke verzamelingen van één persoon zijn, en niet van het huishouden
    omzettingen: dict[str, Callable[[], None]] = field(default_factory=dict)  # naam -> functie, elk precies één keer
    # Lijsten met namen (kern/labels.py) van het huishouden -> waar de verwijzing staat: (verzameling, veld, is een lijst)
    labels: dict[str, list[tuple[str, str, bool]]] = field(default_factory=dict)
    # Iemand gaat uit het huishouden: verwijzingen tussen zijn gegevens en die van een ander losmaken
    uit_elkaar: Callable[[], None] | None = None
    bronnen: tuple[Bron, ...] = ()                  # wat er bij Aangifte moet staan
    melding: Callable[[date], Melding | None] | None = None
    jaarregels: tuple[Jaarregel, ...] = ()          # bedragen en grenzen van de overheid, per jaar
    leesfuncties: list[Leesfunctie] = field(default_factory=list)
