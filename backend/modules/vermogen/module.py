"""Vermogen: rekeningen, beleggingen, bezit en schulden, met hun standen."""
from kern.module import Module
from modules.aangifte.box3 import neem_standen_over
from modules.vermogen import route, standen
from modules.vermogen.gegevens import SCHEMAS, klaarzetten
from modules.vermogen.lezen import LEESFUNCTIES


def beginwaarden() -> None:
    # Standen stonden eerst in de rekening en in de post bij Aangifte. Die laatste gaat voor, dus als tweede
    standen.neem_over()
    neem_standen_over()


MODULE = Module(
    naam="vermogen",
    titel="Vermogen",
    routers=[route.router],
    schemas=SCHEMAS,
    persoonlijk=("accounts", "balances"),
    klaarzetten=klaarzetten,
    beginwaarden=beginwaarden,
    leesfuncties=LEESFUNCTIES,
)
