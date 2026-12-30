"""Lijstjes: eenvoudige to-do's, verdeeld over eigen lijstjes."""
from kern.module import Module
from modules.lijstjes import route, widget
from modules.lijstjes.gegevens import SCHEMAS, klaarzetten
from modules.lijstjes.lezen import LEESFUNCTIES
from modules.lijstjes.melding import melding
from modules.lijstjes.regels import zorg_voor_algemene_lijst

MODULE = Module(
    naam="lijstjes",
    titel="Lijstjes",
    routers=[route.router, widget.router],
    schemas=SCHEMAS,
    persoonlijk=("todo_lists",),
    klaarzetten=klaarzetten,
    beginwaarden=zorg_voor_algemene_lijst,
    melding=melding,
    leesfuncties=LEESFUNCTIES,
)
