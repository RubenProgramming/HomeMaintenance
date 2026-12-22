import os
from dotenv import load_dotenv
from gridfs import GridFSBucket
from pymongo import MongoClient
from pymongo.collation import Collation

load_dotenv()

MONGO_URL = os.environ["MONGO_URL"]

client = MongoClient(MONGO_URL, tz_aware=True)
db = client["onderhoud"]
assets_col = db["assets"]
tasks_col = db["tasks"]
logs_col = db["logs"]
rooms_col = db["rooms"]
categories_col = db["categories"]
contract_categories_col = db["contract_categories"]  # categorieën van vaste lasten (los van die van apparaten)
accounts_col = db["accounts"]     # rekeningen, beleggingen, bezit en schulden (vermogen)
contracts_col = db["contracts"]   # contracten, verzekeringen en abonnementen
tax_items_col = db["tax_items"]   # stukken voor de belastingaangifte, per jaar
jobs_col = db["jobs"]             # loondienst: contracten per ingangsdatum en bonussen
businesses_col = db["businesses"]  # eigen onderneming (ZZP): ontvangsten en kosten op datum
# Geüploade handleidingen (PDF). GridFS knipt grote bestanden in stukken, zodat ze in MongoDB passen.
handleidingen = GridFSBucket(db, bucket_name="handleidingen")
# Polissen en contracten bij vaste lasten (PDF)
documenten = GridFSBucket(db, bucket_name="documenten")
# Bestanden bij apparaten (typeplaatje, garantiebewijs) en foto's bij het logboek (PDF of foto).
# metadata.assetId staat er altijd bij, zodat definitief verwijderen alles van een apparaat vindt.
bestanden = GridFSBucket(db, bucket_name="bestanden")

# Namen van ruimtes en categorieën vergelijken we zonder op hoofdletters te letten:
# "keuken" en "Keuken" zijn dezelfde ruimte. strength=2 = hoofdletterongevoelig.
NAAM_COLLATIE = Collation(locale="nl", strength=2)
