"""Alle modules van de app. Een nieuwe module: map maken met een module.py en hem hier toevoegen."""
from kern.module import Module
from modules.aangifte.module import MODULE as aangifte
from modules.huis.module import MODULE as huis
from modules.inkomen.module import MODULE as inkomen
from modules.lasten.module import MODULE as lasten
from modules.lijstjes.module import MODULE as lijstjes
from modules.situatie.module import MODULE as situatie
from modules.toeslagen.module import MODULE as toeslagen
from modules.vermogen.module import MODULE as vermogen

# De volgorde is ook die van de meldingen in de ochtend
MODULES: list[Module] = [huis, lasten, vermogen, inkomen, aangifte, situatie, toeslagen, lijstjes]
