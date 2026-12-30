from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from kern.modellen import Persoonlijk, pyObjectId


class LijstWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)


class LijstNieuw(LijstWrite):
    shared: bool = False  # meteen delen met je huishouden


class StapWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=200)
    done: bool = False


class StapUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    done: bool


class TaakWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=200)
    dueDate: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)
    done: bool = False
    steps: list[StapWrite] = Field(default=[], max_length=100)  # bij terugzetten of verplaatsen
    position: int | None = Field(default=None, ge=0)  # leeg = onderaan; bij terugzetten de oude plek


class TaakUpdate(BaseModel):
    """Alleen wat je meestuurt verandert."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(default=None, min_length=1, max_length=200)
    dueDate: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)
    done: bool = None


class Stap(BaseModel):
    id: str
    title: str
    done: bool


class Taak(BaseModel):
    id: str
    title: str
    dueDate: datetime | None = None
    notes: str | None = None
    doneAt: datetime | None = None
    steps: list[Stap] = []


class Lijst(Persoonlijk):
    id: pyObjectId = Field(alias="_id")
    name: str
    main: bool = False  # de algemene lijst van de eigenaar
    items: list[Taak]
