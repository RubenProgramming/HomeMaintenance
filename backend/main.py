import os
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from kern import backup_route, huishouden_route, meldingen, personen, widget, wie
from kern.huishouden import VELD, als
from kern.opstarten import zet_klaar
from modules import MODULES


@asynccontextmanager
async def lifespan(app: FastAPI):
    zet_klaar(MODULES)
    yield

app = FastAPI(lifespan=lifespan)

# Live (Cloud Run) staat de backend open op internet. Alleen de frontend op Cloudflare
# mag erbij: die stuurt bij elk verzoek de geheime sleutel mee (zie frontend/functions/api).
# Lokaal is APP_SLEUTEL niet gezet, dan werkt alles zoals altijd.
APP_SLEUTEL = os.environ.get("APP_SLEUTEL")

# De ochtendmelding komt van Cloud Scheduler en gaat zelf iedereen langs
ZONDER_PERSOON = {"/push/dagelijks", "/docs", "/openapi.json"}

@app.middleware("http")
async def controleer_sleutel(request: Request, call_next):
    if recht := widget.OPEN_MET_CODE.get((request.method, request.url.path)):
        # Een widget komt niet langs Cloudflare en heeft de sleutel dus niet, maar wel een eigen code
        persoon = await run_in_threadpool(widget.wie_heeft, request.headers.get("Authorization"), recht)
        if not persoon:
            return JSONResponse(status_code=401, content={"detail": "Deze widget is niet meer gekoppeld"})
        with als(persoon[VELD], persoon["_id"]):
            return await call_next(request)
    vrij = request.url.path == "/" or request.method == "OPTIONS"  # "/" = health check
    if APP_SLEUTEL and not vrij:
        meegestuurd = request.headers.get("X-App-Sleutel", "")
        # compare_digest: even lang over elke vergelijking, zodat je de sleutel niet kunt raden via de tijd
        if not secrets.compare_digest(meegestuurd, APP_SLEUTEL):
            return JSONResponse(status_code=401, content={"detail": "Geen toegang"})
    if vrij or request.url.path in ZONDER_PERSOON:
        return await call_next(request)
    try:
        persoon = await run_in_threadpool(wie.bepaal, request.headers.get("X-Access-Token"))
    except wie.Onbekend as fout:
        return JSONResponse(status_code=fout.status, content={"detail": str(fout)})
    # Vanaf hier ziet elk verzoek alleen wat deze persoon mag zien (kern/huishouden.py)
    with als(persoon[VELD], persoon["_id"]):
        return await call_next(request)

# Toegestane adressen voor de browser (CORS), komma-gescheiden. Live gaat alles via
# Cloudflare (zelfde adres als de frontend), dus daar is dit niet nodig.
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"status": "ok"}

for kern in (meldingen, backup_route, huishouden_route, personen, widget):
    app.include_router(kern.router)
for module in MODULES:
    for router in module.routers:
        app.include_router(router)
