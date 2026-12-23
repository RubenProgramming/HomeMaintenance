"""Vermogen: rekeningen, beleggingen, bezit en schulden, met hun standen."""
from kern.module import Module
from modules.vermogen import route
from modules.vermogen.gegevens import SCHEMAS, klaarzetten
from modules.vermogen.lezen import LEESFUNCTIES

MODULE = Module(
    naam="vermogen",
    titel="Vermogen",
    routers=[route.router],
    schemas=SCHEMAS,
    persoonlijk=("accounts",),
    klaarzetten=klaarzetten,
    leesfuncties=LEESFUNCTIES,
)
