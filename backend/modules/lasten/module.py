"""Vaste lasten: contracten, verzekeringen en abonnementen."""
from kern.labels import maak_router
from kern.module import Module
from modules.lasten import route
from modules.lasten.aangifte import CONTRACT
from modules.lasten.gegevens import (
    SCHEMAS,
    beginwaarden,
    contract_categories_col,
    contracts_col,
    klaarzetten,
)
from modules.lasten.lezen import LEESFUNCTIES
from modules.lasten.melding import melding
from modules.lasten.verhuizen import uit_elkaar

MODULE = Module(
    naam="lasten",
    titel="Vaste lasten",
    routers=[
        route.router,
        maak_router(
            "contract-categories", contract_categories_col, "categoryId", "Vaste lasten", False, "Categorie",
            doel_col=contracts_col, item=("contract", "contracten"),
        ),
    ],
    schemas=SCHEMAS,
    persoonlijk=("contracts",),
    klaarzetten=klaarzetten,
    beginwaarden=beginwaarden,
    uit_elkaar=uit_elkaar,
    bronnen=(CONTRACT,),
    melding=melding,
    leesfuncties=LEESFUNCTIES,
)
