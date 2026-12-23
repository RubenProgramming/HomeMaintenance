import os

from dotenv import load_dotenv
from gridfs import GridFSBucket
from pymongo import MongoClient
from pymongo.collation import Collation

load_dotenv()

MONGO_URL = os.environ["MONGO_URL"]

client = MongoClient(MONGO_URL, tz_aware=True)
db = client["onderhoud"]

# Verzamelingen van een module staan in modules/<naam>/gegevens.py. Hier alleen wat iedereen deelt.
instellingen_col = db["instellingen"]        # losse instellingen: sleutels voor meldingen, wat er al verstuurd is
abonnementen_col = db["push_abonnementen"]   # telefoons die meldingen krijgen
omzettingen_col = db["meta"]                 # welke omzettingen van gegevens al gedaan zijn (_id = de naam)

# Documenten (PDF of foto) bij contracten, lonen en posten van de aangifte
documenten = GridFSBucket(db, bucket_name="documenten")

# Namen van ruimtes en categorieën vergelijken we zonder op hoofdletters te letten:
# "keuken" en "Keuken" zijn dezelfde ruimte. strength=2 = hoofdletterongevoelig.
NAAM_COLLATIE = Collation(locale="nl", strength=2)
