from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from kern.modellen import Link, Persoonlijk, pyObjectId

# VASTE LASTEN: contracten (zie regels.py en route.py)
#
# Contracten, verzekeringen en abonnementen zijn hetzelfde soort gegeven (kind).
# Bedragen in centen (14295 = € 142,95): met kommagetallen rekent een computer net niet exact.

class Price(BaseModel):
    # Een bedrag vanaf een datum. Een nieuw bedrag (premie omhoog) = een nieuwe regel,
    # zo blijft de geschiedenis zichtbaar.
    model_config = ConfigDict(extra="forbid")
    amount: int = Field(ge=0, le=100_000_000)     # centen
    per: Literal["month", "quarter", "year"]
    since: datetime


class ContractDocument(BaseModel):
    # Polis of contract als PDF (zelfde opslag als de handleiding van een apparaat)
    fileId: pyObjectId
    filename: str
    size: int
    pages: int
    uploadedAt: datetime
    suggestions: dict | None = None   # wat Claude uit het document las


# Contracten uit Vaste lasten kunnen meetellen als een van deze soorten; inkomen niet (dat is geen vaste last)
ContractTaxKind = Literal["pension", "gift", "care", "home", "bank", "other"]
RenewUnit = Literal["months", "years"]
NoticeUnit = Literal["days", "weeks", "months"]


class GiftGegevens(BaseModel):
    # Wat de aangifte bij een gift vraagt. Periodiek: vastgelegd in een akte, minstens 5 jaar.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    anbi: bool | None = None                    # alleen giften aan een ANBI tellen mee
    rsin: str | None = Field(default=None, max_length=20)  # fiscaal nummer van de instelling
    deed: Literal["notarial", "private"] | None = None     # notariële of onderhandse akte
    deedNumber: str | None = Field(default=None, max_length=40)  # transactienummer
    deedStart: datetime | None = None
    deedYears: int | None = Field(default=None, ge=1, le=99)


class Contract(Persoonlijk):
    id: pyObjectId = Field(alias="_id")
    kind: Literal["contract", "insurance", "subscription"]
    name: str
    category: str | None = None
    provider: str | None = None
    reference: str | None = None       # polis-, klant- of contractnummer
    accountId: pyObjectId | None = None
    prices: list[Price] = []
    startDate: datetime | None = None
    endDate: datetime | None = None
    # Wat er op de einddatum gebeurt:
    # ends = stopt, renews = stilzwijgend verlengd (met renewEvery/renewUnit), monthly = doorlopend, per maand opzegbaar
    renewal: Literal["ends", "renews", "monthly"] = "monthly"
    renewEvery: int | None = None
    renewUnit: RenewUnit | None = None
    noticeEvery: int | None = None     # opzegtermijn
    noticeUnit: NoticeUnit | None = None
    notes: str | None = None
    links: list[Link] = []
    document: ContractDocument | None = None
    taxKind: ContractTaxKind | None = None     # telt mee voor de belasting (als post bij Belasting)
    taxPeriodic: bool = False          # bij giften: periodieke gift
    taxGift: GiftGegevens | None = None  # bij giften: ANBI, RSIN, akte; gaat elk jaar naar de post
    archivedAt: datetime | None = None  # beëindigd
    # Uitgerekend door de backend (regels.py), niet opgeslagen:
    currentPrice: Price | None = None
    monthly: int = 0                   # huidig bedrag omgerekend naar per maand, in centen
    nextEnd: datetime | None = None    # eerstvolgende einddatum (bij verlengen telkens doorgeschoven)
    cancelBy: datetime | None = None   # uiterlijk opzeggen op (einddatum min opzegtermijn)


class ContractWrite(BaseModel):
    # Nieuw contract (POST). Bij wijzigen (PATCH) is alles optioneel, zie ContractUpdate.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["contract", "insurance", "subscription"]
    name: str = Field(min_length=1, max_length=80)
    category: str | None = Field(default=None, max_length=60)
    provider: str | None = Field(default=None, max_length=80)
    reference: str | None = Field(default=None, max_length=80)
    accountId: str | None = None
    prices: list[Price] = Field(min_length=1, max_length=100)
    startDate: datetime | None = None
    endDate: datetime | None = None
    renewal: Literal["ends", "renews", "monthly"] = "monthly"
    renewEvery: int | None = Field(default=None, ge=1, le=120)
    renewUnit: RenewUnit | None = None
    noticeEvery: int | None = Field(default=None, ge=1, le=365)
    noticeUnit: NoticeUnit | None = None
    notes: str | None = Field(default=None, max_length=4000)
    links: list[Link] = Field(default=[], max_length=20)
    taxKind: ContractTaxKind | None = None
    taxPeriodic: bool = False
    taxGift: GiftGegevens | None = None


class ContractUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["contract", "insurance", "subscription"] = None
    name: str = Field(default=None, min_length=1, max_length=80)
    category: str | None = Field(default=None, max_length=60)
    provider: str | None = Field(default=None, max_length=80)
    reference: str | None = Field(default=None, max_length=80)
    accountId: str | None = None
    prices: list[Price] = Field(default=None, min_length=1, max_length=100)  # hele lijst vervangen
    startDate: datetime | None = None
    endDate: datetime | None = None
    renewal: Literal["ends", "renews", "monthly"] = None
    renewEvery: int | None = Field(default=None, ge=1, le=120)
    renewUnit: RenewUnit | None = None
    noticeEvery: int | None = Field(default=None, ge=1, le=365)
    noticeUnit: NoticeUnit | None = None
    notes: str | None = Field(default=None, max_length=4000)
    links: list[Link] = Field(default=None, max_length=20)
    taxKind: ContractTaxKind | None = None
    taxPeriodic: bool = None
    taxGift: GiftGegevens | None = None
