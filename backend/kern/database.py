import os

from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.collation import Collation

from kern.huishouden import EigenOpslag, EigenVerzameling

load_dotenv()

MONGO_URL = os.environ["MONGO_URL"]

client = MongoClient(MONGO_URL, tz_aware=True)
db = client["onderhoud"]

# Verzamelingen van een module staan in modules/<naam>/gegevens.py. Hier alleen wat iedereen deelt.
instellingen_col = db["instellingen"]        # van de hele app, zoals de sleutels voor meldingen (zie kern/instellingen.py)
huishoudens_col = db["households"]           # wie samen gegevens deelt
leden_col = db["users"]                      # wie er kan inloggen, elk in één huishouden
uitnodigingen_col = db["invites"]            # om bij een huishouden te komen (alleen een hash van de code)
abonnementen_col = EigenVerzameling(db["push_abonnementen"], persoonlijk=True)  # telefoons die meldingen krijgen
regels_col = db["rules"]                      # bedragen van de overheid per jaar, voor iedereen (kern/jaarregels.py)
omzettingen_col = db["meta"]                 # welke omzettingen van gegevens al gedaan zijn (_id = de naam)

# Documenten (PDF of foto) bij contracten, lonen en posten van de aangifte
documenten = EigenOpslag(db, "documenten", persoonlijk=True)

# Wat er van elk bestand bekend is (kern/bestanden.py): van het huis, of van één persoon
huis_bestanden_col = EigenVerzameling(db["files"])
eigen_bestanden_col = EigenVerzameling(db["files"], persoonlijk=True)

# Namen van ruimtes en categorieën vergelijken we zonder op hoofdletters te letten:
# "keuken" en "Keuken" zijn dezelfde ruimte. strength=2 = hoofdletterongevoelig.
NAAM_COLLATIE = Collation(locale="nl", strength=2)
