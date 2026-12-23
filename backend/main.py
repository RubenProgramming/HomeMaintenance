import os
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from kern import backup_route, meldingen
from kern.huishouden import als
from kern.opstarten import eerste_huishouden, zet_klaar
from modules import MODULES


@asynccontextmanager
async def lifespan(app: FastAPI):
    zet_klaar(MODULES)
    # Er is nu nog één huishouden. Straks bepaalt wie er inlogt welk huishouden het is.
    app.state.huishouden = eerste_huishouden()
    yield

app = FastAPI(lifespan=lifespan)

# Live (Cloud Run) staat de backend open op internet. Alleen de frontend op Cloudflare
# mag erbij: die stuurt bij elk verzoek de geheime sleutel mee (zie frontend/functions/api).
# Lokaal is APP_SLEUTEL niet gezet, dan werkt alles zoals altijd.
APP_SLEUTEL = os.environ.get("APP_SLEUTEL")

@app.middleware("http")
async def controleer_sleutel(request: Request, call_next):
    vrij = request.url.path == "/" or request.method == "OPTIONS"  # "/" = health check
    if APP_SLEUTEL and not vrij:
        meegestuurd = request.headers.get("X-App-Sleutel", "")
        # compare_digest: even lang over elke vergelijking, zodat je de sleutel niet kunt raden via de tijd
        if not secrets.compare_digest(meegestuurd, APP_SLEUTEL):
            return JSONResponse(status_code=401, content={"detail": "Geen toegang"})
    # Vanaf hier ziet elk verzoek alleen de gegevens van dit huishouden (kern/huishouden.py)
    with als(request.app.state.huishouden):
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

for kern in (meldingen, backup_route):
    app.include_router(kern.router)
for module in MODULES:
    for router in module.routers:
        app.include_router(router)
