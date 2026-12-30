"""Mijn huis: apparaten, onderhoud, logboek en handleidingen."""
from kern.labels import maak_router
from kern.module import Module
from modules.huis import apparaten, bestanden, handleiding_route, logboek, taken, widget
from modules.huis.gegevens import (
    OMZETTINGEN,
    SCHEMAS,
    assets_col,
    beginwaarden,
    categories_col,
    klaarzetten,
    rooms_col,
)
from modules.huis.lezen import LEESFUNCTIES
from modules.huis.melding import melding

MODULE = Module(
    naam="huis",
    titel="Mijn huis",
    routers=[
        apparaten.router, taken.router, logboek.router, handleiding_route.router, bestanden.router, widget.router,
        maak_router("rooms", rooms_col, "roomIds", "Ruimtes", True, "Ruimte", is_lijst=True, doel_col=assets_col),
        maak_router("categories", categories_col, "categoryId", "Categorieën", False, "Categorie", doel_col=assets_col),
    ],
    schemas=SCHEMAS,
    klaarzetten=klaarzetten,
    beginwaarden=beginwaarden,
    omzettingen=OMZETTINGEN,
    labels={"room": [("assets", "roomIds", True)], "category": [("assets", "categoryId", False)]},
    melding=melding,
    leesfuncties=LEESFUNCTIES,
)
