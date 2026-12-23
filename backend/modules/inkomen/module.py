"""Inkomen: loondienst en eigen onderneming (ZZP)."""
from kern.module import Module
from modules.inkomen import route, zzp
from modules.inkomen.gegevens import SCHEMAS, klaarzetten
from modules.inkomen.lezen import LEESFUNCTIES

MODULE = Module(
    naam="inkomen",
    titel="Inkomen",
    routers=[route.router, zzp.router],
    schemas=SCHEMAS,
    klaarzetten=klaarzetten,
    leesfuncties=LEESFUNCTIES,
)
