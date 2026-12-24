"""Mijn situatie: partner, woning en gezin. Je vult het één keer in, bij Instellingen, en elke module gebruikt het."""
from kern.module import Module
from modules.situatie import route
from modules.situatie.gegevens import SCHEMAS, klaarzetten
from modules.situatie.lezen import LEESFUNCTIES

MODULE = Module(
    naam="situatie",
    titel="Mijn situatie",
    routers=[route.router],
    schemas=SCHEMAS,
    persoonlijk=("situations",),
    klaarzetten=klaarzetten,
    leesfuncties=LEESFUNCTIES,
)
