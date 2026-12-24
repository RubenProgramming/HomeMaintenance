from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from kern.modellen import MAX_CENTEN

Bedrag = Field(default=None, ge=0, le=MAX_CENTEN)


class SituatieWrite(BaseModel):
    """Alles wat je zelf invult. Leeg = wat er al in de app staat, of nog niet bekend."""
    model_config = ConfigDict(extra="forbid")
    partner: bool | None = None
    income: int | None = Bedrag
    partnerIncome: int | None = Bedrag
    assets: int | None = Bedrag
    partnerAssets: int | None = Bedrag
    owner: bool | None = None
    rent: int | None = Bedrag


class StatusWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["done", "dismissed"] | None = None  # None = nog niets mee gedaan
    received: int | None = Bedrag                       # wat je per maand krijgt


class Veld(BaseModel):
    """value telt mee. entered = zelf ingevuld, known = wat er in de app staat."""
    value: int | bool | None
    entered: int | bool | None = None
    known: int | bool | None = None
    note: str | None = None


class SituatieUit(BaseModel):
    partner: bool | None
    income: Veld
    partnerIncome: Veld
    assets: Veld
    partnerAssets: Veld
    owner: Veld
    rent: Veld


class Toeslag(BaseModel):
    kind: str
    name: str
    outcome: Literal["yes", "no", "missing", "check"]
    monthly: int | None           # wat je volgens de schatting per maand krijgt
    yearly: int | None
    short: str | None             # waarom niet, in een paar woorden voor in de lijst
    reason: str                   # in één of twee zinnen waarom
    missing: list[str]            # wat we nog moeten weten
    notes: list[str]
    status: Literal["done", "dismissed"] | None
    statusAt: datetime | None
    received: int | None
    change: str | None            # het klopt niet (meer) met wat je krijgt of toen invulde
    sources: list[str]
    checkedAt: datetime | None


class ToeslagenJaar(BaseModel):
    year: int
    years: list[int]
    situation: SituatieUit
    benefits: list[Toeslag]
    monthly: int                  # alles bij elkaar, zonder wat je niet nodig vindt
    openMonthly: int              # waar je nog niets mee gedaan hebt
    calculator: str               # de proefberekening van de Belastingdienst
    applyUntil: datetime | None   # tot wanneer je het voor dit jaar kunt aanvragen, als we dat weten
