from datetime import datetime, timezone
from typing import Annotated, Literal
from pydantic import BaseModel, BeforeValidator, Field, ConfigDict, model_validator

pyObjectId = Annotated[str, BeforeValidator(str)]

MAX_CENTEN = 10_000_000_000  # € 100 miljoen; alle bedragen zijn in centen

# LINKS (bij apparaten en taken: handleiding, instructievideo, onderdeel bestellen, ...)

class Link(BaseModel):
    # label is optioneel; zonder label toont de app de naam van de site.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    url: str = Field(min_length=8, max_length=1000, pattern=r"^https?://")
    label: str | None = Field(default=None, max_length=80)

# HANDLEIDING (één PDF per apparaat, zie routers/handleiding.py)

class Manual(BaseModel):
    fileId: pyObjectId
    filename: str
    size: int
    pages: int
    language: Literal["nl", "en"] | None = None   # welk deel we lezen; None = hele PDF
    firstPage: int                                # dat deel, als PDF-paginanummers (vanaf 1)
    lastPage: int
    scanned: bool = False                         # geen tekst in de PDF (gescand)
    uploadedAt: datetime
    sourceUrl: str | None = None
    suggestions: dict | None = None               # laatste voorstellen van Claude (taken, merk, model, specs)

# BESTANDEN BIJ EEN APPARAAT (zie routers/bestanden.py)

BestandSoort = Literal["typeplate", "warranty", "receipt", "photo", "other"]

class AssetFile(BaseModel):
    fileId: pyObjectId
    filename: str
    contentType: str                  # application/pdf, image/jpeg, image/png of image/webp
    size: int
    kind: BestandSoort
    uploadedAt: datetime

# ASSETS
#
# Ruimtes: een apparaat kan in meerdere ruimtes staan (rookmelders, radiatoren).
# - locations: alle ruimtes, de eerste is de "hoofdruimte"
# - location: altijd gelijk aan locations[0]. Blijft bestaan voor het databaseschema en
#   oudere versies van de app; de backend houdt hem bij, de app hoeft hem niet te sturen.

def schone_ruimtes(namen):
    """Spaties weg, lege eruit, dubbele eruit (zonder op hoofdletters te letten), volgorde blijft."""
    uit = []
    for naam in namen or []:
        naam = (naam or "").strip()
        if naam and naam.lower() not in [n.lower() for n in uit]:
            uit.append(naam)
    return uit


def _ruimtes_invoer(data):
    # Oudere app stuurt nog "location" (één ruimte): omzetten naar "locations"
    if isinstance(data, dict):
        data = dict(data)
        oud = data.pop("location", None)
        if "locations" not in data and oud is not None:
            data["locations"] = [oud]
        if isinstance(data.get("locations"), list):
            data["locations"] = schone_ruimtes(data["locations"])
    return data


class Asset(BaseModel):
    id: pyObjectId = Field(alias="_id")
    name: str
    category: str | None = None
    location: str
    locations: list[str] = []

    @model_validator(mode="before")
    @classmethod
    def vul_locations(cls, data):
        # Apparaat van vóór meerdere ruimtes: alleen "location"
        if isinstance(data, dict) and not data.get("locations") and data.get("location"):
            data = dict(data)
            data["locations"] = [data["location"]]
        return data
    brand: str | None = None
    model: str | None = None
    installedAt: datetime | None = None
    specs: dict = {}
    links: list[Link] = []           # handleiding, website van de fabrikant, ...
    manual: Manual | None = None     # geüploade handleiding (PDF)
    files: list[AssetFile] = []      # typeplaatje, garantiebewijs, aankoopbon, ...
    archivedAt: datetime | None = None

class AssetCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1)
    category: str | None = None
    locations: list[str] = Field(min_length=1, max_length=30)
    brand: str | None = None
    model: str | None = None
    installedAt: datetime | None = None
    specs: dict = {}
    links: list[Link] = Field(default=[], max_length=20)

    @model_validator(mode="before")
    @classmethod
    def ruimtes(cls, data):
        return _ruimtes_invoer(data)

class AssetUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = None
    category: str | None = None
    locations: list[str] = Field(default=None, min_length=1, max_length=30)  # hele lijst vervangen
    brand: str | None = None
    model: str | None = None
    installedAt: datetime | None = None
    specs: dict = None
    links: list[Link] = Field(default=None, max_length=20)  # hele lijst vervangen

    @model_validator(mode="before")
    @classmethod
    def ruimtes(cls, data):
        return _ruimtes_invoer(data)


# TASKS

class Task(BaseModel):
    id: pyObjectId = Field(alias="_id")
    assetId: pyObjectId
    title: str
    every: int
    unit: Literal["days", "weeks", "months", "years"]
    nextDue: datetime | None = None
    notes: str | None = None          # uitleg: wat moet er precies gebeuren
    links: list[Link] = []            # handleiding, video, onderdeel bestellen, ...
    manualPage: int | None = None     # bron: pagina in de handleiding van het apparaat (PDF-pagina)
    archivedAt: datetime | None = None

class TaskOverview(BaseModel):
    id: pyObjectId = Field(alias="_id")
    title: str
    nextDue: datetime | None = None
    assetName: str
    location: str

class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    assetId: str
    title: str
    every: int = Field(gt=0)
    unit: Literal["days", "weeks", "months", "years"]
    nextDue: datetime
    notes: str | None = Field(default=None, max_length=4000)
    links: list[Link] = Field(default=[], max_length=20)
    manualPage: int | None = Field(default=None, ge=1)

class TaskUpdate(BaseModel):
    # Alles optioneel: je stuurt alleen wat je wilt wijzigen (zie PATCH /tasks/{id}).
    # Ook "uitstellen" is gewoon een PATCH met alleen nextDue.
    # Een expliciete null (bijv. "title": null) mag niet: het type is dan geen str.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(default=None, min_length=1)
    every: int = Field(default=None, gt=0)
    unit: Literal["days", "weeks", "months", "years"] = None
    nextDue: datetime = None
    notes: str | None = Field(default=None, max_length=4000)  # null = uitleg weghalen
    links: list[Link] = Field(default=None, max_length=20)  # hele lijst vervangen
    manualPage: int | None = Field(default=None, ge=1)      # null = bron weghalen

# LOGS

class Log(BaseModel):
    id: pyObjectId = Field(alias="_id")
    taskId: pyObjectId | None = None
    assetId: pyObjectId
    # Alleen bij los onderhoud (reparatie, storing). Bij een afgevinkte taak blijft dit leeg:
    # de UI toont dan de titel van de taak.
    title: str | None = None
    doneAt: datetime
    performedBy: str | None = None
    cost: int | None = None  # in centen
    notes: str | None = None
    attachments: list[pyObjectId] = []   # foto's (fileId's in GridFS "bestanden"), zie routers/bestanden.py

class LogCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    doneAt: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    performedBy: str | None = None
    cost: int | None = Field(default=None, ge=0, le=MAX_CENTEN)  # in centen
    notes: str | None = None
    # Foto's gaan apart, na het aanmaken: POST /logs/{id}/fotos

class ManualLogCreate(LogCreate):
    # Los onderhoud vastleggen (POST /assets/{id}/logs): zonder taak, dus een titel is verplicht,
    # bijv. "Pomp vervangen". str_strip_whitespace: alleen spaties telt niet als titel.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=120)

class LogUpdate(BaseModel):
    # Een logregel achteraf corrigeren (PATCH /logs/{id}). Alles optioneel, alleen wat je
    # meestuurt verandert (exclude_unset). title en doneAt mogen niet leeg (null) worden.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(default=None, min_length=1, max_length=120)
    doneAt: datetime = None
    performedBy: str | None = None
    cost: int | None = Field(default=None, ge=0, le=MAX_CENTEN)  # in centen
    notes: str | None = None


# RUIMTES EN CATEGORIEËN (zelfde vorm, zie routers/labels.py)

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


# VASTE LASTEN: contracten (zie lasten.py en routers/lasten.py)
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
TaxKind = Literal["income", "pension", "gift", "care", "home", "bank", "other"]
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


class Contract(BaseModel):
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
    # Uitgerekend door de backend (lasten.py), niet opgeslagen:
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


# BELASTING (stukken verzamelen voor de aangifte inkomstenbelasting, zie routers/belasting.py)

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


class ZzpBedragen(BaseModel):
    revenue: int
    costs: int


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


# INKOMEN (loondienst: contracten per ingangsdatum en bonussen, zie routers/inkomen.py)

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


class Baan(BaseModel):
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


# Eigen onderneming (ZZP): geen contract, maar losse bedragen op datum (zie routers/zzp.py)

class ZzpBoekingWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["revenue", "cost"]
    date: datetime                                             # telt in het jaar van deze dag
    amount: int = Field(gt=0, le=MAX_CENTEN)                   # zonder btw
    description: str | None = Field(default=None, max_length=100)


class ZzpBoeking(ZzpBoekingWrite):
    model_config = ConfigDict(extra="ignore")
    id: str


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


class Bedrijf(BedrijfWrite):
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


# VERMOGEN (rekeningen, beleggingen, bezit en schulden, zie vermogen.py)

RekeningSoort = Literal["payment", "savings", "investment", "crypto", "lent", "property", "other", "debt", "home", "mortgage", "pension"]


class Balance(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: datetime
    amount: int = Field(ge=0, le=MAX_CENTEN)  # een schuld ook positief: de soort bepaalt het teken


class Account(BaseModel):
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
