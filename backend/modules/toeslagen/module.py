"""Toeslagen: waar je recht op hebt, en wat je al geregeld hebt."""
from kern.module import Module
from modules.toeslagen import route
from modules.toeslagen.bedragen import JAARREGELS
from modules.toeslagen.gegevens import SCHEMAS, klaarzetten
from modules.toeslagen.lezen import LEESFUNCTIES

MODULE = Module(
    naam="toeslagen",
    titel="Toeslagen",
    routers=[route.router],
    schemas=SCHEMAS,
    persoonlijk=("benefits",),
    klaarzetten=klaarzetten,
    jaarregels=JAARREGELS,
    leesfuncties=LEESFUNCTIES,
)
