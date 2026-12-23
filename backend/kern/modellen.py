"""Vormen die alle modules gebruiken."""
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

pyObjectId = Annotated[str, BeforeValidator(str)]

MAX_CENTEN = 10_000_000_000  # € 100 miljoen; alle bedragen zijn in centen


class Persoonlijk(BaseModel):
    """Van wie het is, bij alles over geld (zie kern/delen.py)."""
    ownerId: pyObjectId | None = None
    shared: bool = False


# LINKS (bij apparaten en taken: handleiding, instructievideo, onderdeel bestellen, ...)

class Link(BaseModel):
    # label is optioneel; zonder label toont de app de naam van de site.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    url: str = Field(min_length=8, max_length=1000, pattern=r"^https?://")
    label: str | None = Field(default=None, max_length=80)


# RUIMTES EN CATEGORIEËN (zelfde vorm, zie labels.py)

class Label(BaseModel):
    id: pyObjectId = Field(alias="_id")
    name: str
    order: int
    icon: str | None = None  # naam van een icoon in de frontend (alleen gebruikt bij categorieën)
    assetCount: int = 0   # actieve apparaten (wat je in de app ziet)
    totalCount: int = 0   # inclusief gearchiveerd (die verhuizen ook mee)

class LabelWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)

class LabelUpdate(BaseModel):
    # Allebei optioneel: hernoemen, een icoon kiezen, of allebei. icon: null = icoon weghalen.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(default=None, min_length=1, max_length=60)
    icon: str | None = Field(default=None, max_length=40)
