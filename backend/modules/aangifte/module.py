"""Aangifte: de stukken voor de inkomstenbelasting, per jaar."""
from kern.module import Module
from modules.aangifte import route
from modules.aangifte.gegevens import SCHEMAS, beginwaarden, klaarzetten
from modules.aangifte.lezen import LEESFUNCTIES
from modules.aangifte.melding import melding

MODULE = Module(
    naam="aangifte",
    titel="Aangifte",
    routers=[route.router],
    schemas=SCHEMAS,
    persoonlijk=("tax_items",),
    klaarzetten=klaarzetten,
    beginwaarden=beginwaarden,
    melding=melding,
    leesfuncties=LEESFUNCTIES,
)
