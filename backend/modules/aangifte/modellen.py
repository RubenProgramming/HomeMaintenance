from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from kern.modellen import MAX_CENTEN, pyObjectId
from modules.aangifte.gegevens import VELD_PER_BRON, bron_id
from modules.inkomen.modellen import ZzpBedragen
from modules.lasten.modellen import GiftGegevens

# BELASTING (stukken verzamelen voor de aangifte inkomstenbelasting, zie route.py)

TaxKind = Literal["income", "pension", "gift", "care", "home", "bank", "other"]
TaxStatus = Literal["expected", "received", "skipped"]
Box3Soort = Literal["bank", "investment", "other", "debt"]  # bankrekening, beleggingen, ander bezit, schuld


class Box3Cijfers(BaseModel):
    # Bezit en schulden (box 3), naast het bedrag van de post (= de stand op 1 januari). Centen.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    accountNumber: str | None = Field(default=None, max_length=40)
    endValue: int | None = Field(default=None, ge=0, le=MAX_CENTEN)       # stand op 31 december
    dividendTaxNl: int | None = Field(default=None, ge=0, le=MAX_CENTEN)  # ingehouden Nederlandse dividendbelasting
    foreignTax: int | None = Field(default=None, ge=0, le=MAX_CENTEN)     # buitenlandse bronbelasting
    dividends: int | None = Field(default=None, ge=0, le=MAX_CENTEN)
    interest: int | None = Field(default=None, ge=0, le=MAX_CENTEN)       # ontvangen rente; bij een schuld de betaalde rente
    deposits: int | None = Field(default=None, ge=0, le=MAX_CENTEN)       # stortingen (werkelijk rendement)
    withdrawals: int | None = Field(default=None, ge=0, le=MAX_CENTEN)    # opnames


InkomenSoort = Literal["salary", "business"]  # loon of uitkering, eigen onderneming (ZZP)
ZzpStuk = Literal["results", "balance", "vat1", "vat2", "vat3", "vat4"]


class LoonCijfers(BaseModel):
    # Loon of uitkering, van de jaaropgave. Het bedrag van de post is het fiscaal loon.
    model_config = ConfigDict(extra="forbid")
    wageTax: int | None = Field(default=None, ge=0, le=MAX_CENTEN)  # ingehouden loonheffing
    laborCredit: int | None = Field(default=None, ge=0, le=MAX_CENTEN)  # verrekende arbeidskorting
    taxCredit: bool | None = None  # loonheffingskorting toegepast (mag maar bij één werkgever tegelijk)


class ZzpCijfers(BaseModel):
    # Eigen onderneming: omzet en kosten zonder btw. Het bedrag van de post is de winst (berekend).
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    revenue: int | None = Field(default=None, ge=0, le=MAX_CENTEN)
    costs: int | None = Field(default=None, ge=0, le=MAX_CENTEN)
    form: Literal["enterprise", "other"] | None = None  # winst uit onderneming of resultaat uit overige werkzaamheden
    kvk: str | None = Field(default=None, max_length=20)
    kor: bool = False                                   # kleineondernemersregeling: geen btw-aangiftes
    received: list[ZzpStuk] = Field(default=[], max_length=6)  # welke stukken je al hebt


class TaxDocument(BaseModel):
    # Een PDF of foto (bijv. van een bevestigingsmail of kwitantie)
    fileId: pyObjectId
    filename: str
    contentType: str
    size: int
    pages: int | None = None           # alleen bij PDF
    uploadedAt: datetime
    suggestions: dict | None = None    # wat Claude uit het document las


class TaxItem(BaseModel):
    id: pyObjectId = Field(alias="_id")
    year: int                          # belastingjaar (de aangifte doe je het jaar erna)
    kind: TaxKind
    title: str
    counterparty: str | None = None    # pensioenaanbieder, goed doel, bank, ...
    amount: int | None = None          # centen; nog onbekend bij een verwacht stuk
    date: datetime | None = None
    # expected = moet nog binnenkomen, received = binnen, skipped = dit jaar niet nodig
    status: TaxStatus = "expected"
    recurring: bool = False            # komt elk jaar terug: staat volgend jaar vanzelf klaar
    periodic: bool = False             # gift: periodieke gift (vastgelegd voor 5 jaar)
    notes: str | None = None
    documents: list[TaxDocument] = []
    sourceId: pyObjectId | None = None  # klaargezet vanuit deze post van vorig jaar
    contractId: pyObjectId | None = None  # uit Vaste lasten: van dit contract
    accountId: pyObjectId | None = None  # bezit & schulden: de rekening bij Vermogen
    jobId: pyObjectId | None = None    # jaaropgave van deze loondienst (Inkomen)
    expectedAmount: int | None = None  # uitgerekend: verwacht fiscaal loon volgens het contract
    businessId: pyObjectId | None = None  # cijfers van deze eigen onderneming (Inkomen)
    calculatedBusiness: ZzpBedragen | None = None  # omzet en kosten volgens de losse bedragen bij Inkomen
    linked: bool = False               # het bedrag rekent mee met het contract (telt het nog mee)
    calculatedAmount: int | None = None  # uit Vaste lasten: wat je dat jaar betaalt volgens het contract
    amountOverride: bool = False       # uit Vaste lasten of Inkomen, maar je vulde zelf een ander bedrag in
    asset: Box3Soort | None = None     # bij bezit & schulden; leeg = bankrekening
    box3: Box3Cijfers | None = None
    gift: GiftGegevens | None = None
    income: InkomenSoort | None = None  # bij inkomen; leeg = loon
    wage: LoonCijfers | None = None
    business: ZzpCijfers | None = None

    @model_validator(mode="before")
    @classmethod
    def bron_per_veld(cls, data):
        """In de database is er één source; de app krijgt er per soort een veld van."""
        if not isinstance(data, dict):
            return data
        return {**data, "sourceId": data.get("previousId"), **{veld: bron_id(data, s) for s, veld in VELD_PER_BRON.items()}}


class TaxItemWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    year: int = Field(ge=2000, le=2100)
    kind: TaxKind
    title: str = Field(min_length=1, max_length=100)
    counterparty: str | None = Field(default=None, max_length=100)
    amount: int | None = Field(default=None, ge=0, le=MAX_CENTEN)
    date: datetime | None = None
    status: TaxStatus = "expected"
    recurring: bool = False
    periodic: bool = False
    notes: str | None = Field(default=None, max_length=4000)
    asset: Box3Soort | None = None
    box3: Box3Cijfers | None = None
    gift: GiftGegevens | None = None
    income: InkomenSoort | None = None  # bij inkomen; leeg = loon
    wage: LoonCijfers | None = None
    business: ZzpCijfers | None = None


class TaxItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: TaxKind = None
    title: str = Field(default=None, min_length=1, max_length=100)
    counterparty: str | None = Field(default=None, max_length=100)
    amount: int | None = Field(default=None, ge=0, le=MAX_CENTEN)
    date: datetime | None = None
    status: TaxStatus = None
    recurring: bool = None
    periodic: bool = None
    notes: str | None = Field(default=None, max_length=4000)
    asset: Box3Soort | None = None
    box3: Box3Cijfers | None = None
    gift: GiftGegevens | None = None
    income: InkomenSoort | None = None
    wage: LoonCijfers | None = None
    business: ZzpCijfers | None = None
