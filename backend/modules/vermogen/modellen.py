from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from kern.modellen import MAX_CENTEN, Persoonlijk, pyObjectId
from modules.aangifte.modellen import TaxStatus

# VERMOGEN (rekeningen, beleggingen, bezit en schulden, zie regels.py)

RekeningSoort = Literal["payment", "savings", "investment", "crypto", "lent", "property", "other", "debt", "home", "mortgage", "pension"]


class Balance(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: datetime
    amount: int = Field(ge=0, le=MAX_CENTEN)  # een schuld ook positief: de soort bepaalt het teken


class Account(Persoonlijk):
    id: pyObjectId = Field(alias="_id")
    name: str
    type: RekeningSoort = "payment"
    provider: str | None = None        # bank, broker of geldverstrekker
    number: str | None = None          # rekeningnummer of kenmerk
    last4: str | None = None           # laatste 4 cijfers, ter herkenning
    closedAt: datetime | None = None   # opgeheven, verkocht of afgelost
    notes: str | None = None
    order: int = 0
    contractCount: int = 0             # lopende contracten die hiervan betaald worden


class AccountWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)
    type: RekeningSoort = "payment"
    provider: str | None = Field(default=None, max_length=80)
    number: str | None = Field(default=None, max_length=40)
    last4: str | None = Field(default=None, pattern=r"^\d{4}$")
    notes: str | None = Field(default=None, max_length=4000)
    balances: list[Balance] = Field(default=[], max_length=10)


class AccountUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(default=None, min_length=1, max_length=60)
    type: RekeningSoort = None
    provider: str | None = Field(default=None, max_length=80)
    number: str | None = Field(default=None, max_length=40)
    last4: str | None = Field(default=None, pattern=r"^\d{4}$")
    closedAt: datetime | None = None
    notes: str | None = Field(default=None, max_length=4000)


class AccountMerge(BaseModel):
    model_config = ConfigDict(extra="forbid")
    into: str


class RekeningJaar(BaseModel):
    itemId: pyObjectId                 # de post bij Aangifte
    year: int
    start: int | None = None           # stand op 1 januari
    end: int | None = None             # stand op 31 december
    status: TaxStatus
    documents: int


class RekeningMetStanden(Account):
    box3: bool
    balances: list[Balance]            # tussentijdse standen
    current: Balance | None = None     # laatst bekende stand
    years: list[RekeningJaar]


class VermogenOp(BaseModel):
    date: datetime
    assets: int
    debts: int
    total: int
    missing: list[str]                 # rekeningen waarvan de stand toen niet bekend is


class Vermogen(BaseModel):
    now: VermogenOp
    accounts: list[RekeningMetStanden]
    history: list[VermogenOp]          # op 1 januari, nieuwste jaar eerst
