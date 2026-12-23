"""Wat een module over zichzelf vertelt. De kern kent van een module alleen dit.

Elke map in modules/ heeft een module.py met MODULE = Module(...). Hij doet mee zodra hij in de
lijst in modules/__init__.py staat. Zie docs/modules.md.
"""
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

from fastapi import APIRouter


@dataclass(frozen=True)
class Melding:
    """Eén pushmelding in de ochtend. aantal: over hoeveel dingen hij gaat (voor de logs)."""
    bericht: dict                                 # titel, tekst, url, tag
    aantal: int = 1
    na_versturen: Callable[[], None] | None = None  # onthouden dat hij verstuurd is, als hij maar één keer mag komen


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
    melding: Callable[[date], Melding | None] | None = None
    leesfuncties: list[Leesfunctie] = field(default_factory=list)
