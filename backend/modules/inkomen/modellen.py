from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from kern.modellen import MAX_CENTEN, Persoonlijk, pyObjectId

# INKOMEN (loondienst: contracten per ingangsdatum en bonussen, zie route.py)

class LoonContractWrite(BaseModel):
    # Eén contract of loonsverhoging, geldig vanaf een datum. Bedragen in centen.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    since: datetime
    until: datetime | None = None                              # laatste dag; leeg = onbepaalde tijd
    salary: int = Field(ge=0, le=MAX_CENTEN)                   # bruto per periode, zonder vakantiegeld
    per: Literal["month", "4weeks"] = "month"
    hours: float | None = Field(default=None, gt=0, le=80)     # per week, alleen ter informatie
    holidayPct: float = Field(default=8, ge=0, le=100)
    holidayMonth: int | None = Field(default=5, ge=1, le=12)   # leeg = elke periode bij het loon
    yearEndPct: float = Field(default=0, ge=0, le=100)         # eindejaarsuitkering of 13e maand (8,33)
    pension: int = Field(default=0, ge=0, le=MAX_CENTEN)       # eigen premie per periode


class LoonDocument(BaseModel):
    fileId: pyObjectId
    filename: str
    size: int
    pages: int
    uploadedAt: datetime


class LoonContract(LoonContractWrite):
    model_config = ConfigDict(extra="ignore")
    id: str
    document: LoonDocument | None = None


class Bonus(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)
    amount: int = Field(ge=0, le=MAX_CENTEN)
    date: datetime                                             # telt in de maand van uitbetalen


class LoonTotaal(BaseModel):
    salary: int
    holiday: int
    yearEnd: int
    bonus: int
    gross: int
    pension: int
    taxable: int      # verwacht fiscaal loon: bruto min eigen pensioenpremie


class LoonMaand(BaseModel):
    month: int
    salary: int
    holiday: int
    yearEnd: int
    bonus: int


class LoonJaar(LoonTotaal):
    months: list[LoonMaand]


class Baan(Persoonlijk):
    id: pyObjectId = Field(alias="_id")
    employer: str
    startDate: datetime | None = None      # in dienst sinds, als dat eerder is dan het oudste contract
    notes: str | None = None
    terms: list[LoonContract]
    bonuses: list[Bonus] = []
    # Uitgerekend
    currentTermId: str
    endDate: datetime | None = None
    year: LoonJaar
    actual: int | None = None              # fiscaal loon van de jaaropgave, als die er al is


class BaanWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    employer: str = Field(min_length=1, max_length=80)
    startDate: datetime | None = None
    notes: str | None = Field(default=None, max_length=4000)
    term: LoonContractWrite


class BaanUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    employer: str = Field(default=None, min_length=1, max_length=80)
    startDate: datetime | None = None
    notes: str | None = Field(default=None, max_length=4000)
    bonuses: list[Bonus] = Field(default=None, max_length=100)  # hele lijst vervangen


# Eigen onderneming (ZZP): geen contract, maar losse bedragen op datum (zie zzp.py)

class ZzpBoekingWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["revenue", "cost"]
    date: datetime                                             # telt in het jaar van deze dag
    amount: int = Field(gt=0, le=MAX_CENTEN)                   # zonder btw
    description: str | None = Field(default=None, max_length=100)


class ZzpBoeking(ZzpBoekingWrite):
    model_config = ConfigDict(extra="ignore")
    id: str


class ZzpBedragen(BaseModel):
    revenue: int
    costs: int


class ZzpJaar(ZzpBedragen):
    profit: int                            # negatief bij verlies
    count: int


class BedrijfWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)
    form: Literal["enterprise", "other"] = "other"
    kvk: str | None = Field(default=None, max_length=20)
    kor: bool = False
    notes: str | None = Field(default=None, max_length=4000)


class BedrijfUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(default=None, min_length=1, max_length=80)
    form: Literal["enterprise", "other"] = None
    kvk: str | None = Field(default=None, max_length=20)
    kor: bool = None
    notes: str | None = Field(default=None, max_length=4000)


class Bedrijf(BedrijfWrite, Persoonlijk):
    model_config = ConfigDict(extra="ignore")
    id: pyObjectId = Field(alias="_id")
    entries: list[ZzpBoeking]              # alle jaren, nieuwste eerst
    year: ZzpJaar


class NettoSchatting(BaseModel):
    tax: int
    year: int
    holiday: int


class InkomenMaand(BaseModel):
    gross: int
    net: int | None = None                 # leeg als we de tarieven van dit jaar niet hebben


class InkomenJaar(BaseModel):
    year: int
    month: InkomenMaand                    # wat er nu per maand binnenkomt, los van het gekozen jaar
    jobs: list[Baan]
    businesses: list[Bedrijf] = []
    total: LoonTotaal
    net: NettoSchatting | None = None      # leeg zonder loon, of als we de tarieven van dat jaar niet hebben
