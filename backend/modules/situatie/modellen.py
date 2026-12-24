from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from kern.modellen import MAX_CENTEN

Bedrag = Field(default=None, ge=0, le=MAX_CENTEN)
Relatie = Literal["single", "cohabiting", "married"]
Woning = Literal["own", "rent"]


class SituatieUpdate(BaseModel):
    """Alleen wat je meestuurt verandert. null = nog niet bekend, of wat er al in de app staat."""
    model_config = ConfigDict(extra="forbid")
    relation: Relatie | None = None
    bond: bool | None = None
    partnerIncome: int | None = Bedrag
    partnerAssets: int | None = Bedrag
    home: Woning | None = None
    rent: int | None = Bedrag


class Situatie(BaseModel):
    relation: Relatie | None
    bond: bool | None
    askPartner: bool              # het inkomen en vermogen van je partner tellen ergens mee
    partnerIncome: int | None
    partnerAssets: int | None
    home: Woning | None           # wat geldt: zelf gekozen, of anders uit de app
    homeKnown: Woning | None      # wat er in de app staat
    rent: int | None
    rentKnown: int | None
