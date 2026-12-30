# Live zetten: Cloudflare + Google Cloud Run + MongoDB Atlas

```
telefoon / laptop
      │  https://<project>.pages.dev
      ▼
Cloudflare Access ── inloggen met een code per e-mail (alleen jouw adres)
      │
Cloudflare Pages ─── de React-app (frontend/dist)
      │  /api/...  → frontend/functions/api/[[pad]].js voegt X-App-Sleutel toe
      ▼
Google Cloud Run ─── FastAPI (backend/Dockerfile), weigert alles zonder sleutel (401)
      │  MONGO_URL
      ▼
MongoDB Atlas ────── gratis cluster, database "onderhoud"
```

Lokaal ontwikkelen blijft precies zoals het was (`docker compose up -d` + `npm run dev`):
zonder `APP_SLEUTEL` controleert de backend niets.

Prijzen, gratis limieten en schermnamen kunnen veranderd zijn; de stappen hieronder zijn de route,
niet de exacte knoppen.

## 0. Code op GitHub
Cloud Run en Cloudflare bouwen vanaf `main` op GitHub. Elke push naar `main` zet een nieuwe versie live.

## 1. MongoDB Atlas (database)
1. Maak een gratis cluster (M0) in een Europese regio, bijvoorbeeld Frankfurt.
2. **Database Access**: maak een databasegebruiker met een lang, willekeurig wachtwoord.
3. **Network Access**: voeg `0.0.0.0/0` toe. Cloud Run heeft geen vast IP-adres, dus Atlas moet
   verbindingen van overal toestaan; het sterke wachtwoord is je bescherming.
4. **Connect → Drivers**: kopieer de verbindings-URL (`mongodb+srv://…`) en vul je wachtwoord in.
   Dit is straks `MONGO_URL` op Cloud Run. Deel hem met niemand en zet hem niet in de code.

De backend stelt bij het opstarten schema's in. Een Atlas-gebruiker met alleen "readWrite" mag dat
niet; dan staat er een WAARSCHUWING in de logs en start de app gewoon. Wil je de schema's toch,
geef de gebruiker de rol `dbAdmin` op database `onderhoud`. Eist een oud schema een veld dat niet meer bestaat,
dan start een nieuwe versie zonder die rol niet, en blijft de vorige draaien.

Let op: het gratis cluster maakt geen automatische back-ups. Zie "9. Back-up".

## 2. Je huidige gegevens naar Atlas
Vanuit de projectmap, met Docker aan (vul je Atlas-URL in):

```powershell
# 1. Export uit de lokale database (in de container, dan eruit kopiëren).
#    De inloggegevens komen uit de omgeving van de container zelf, dus je hoeft ze niet te typen.
docker exec onderhoud-mongo sh -c 'mongodump -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db onderhoud --archive=/tmp/onderhoud.archive'
docker cp onderhoud-mongo:/tmp/onderhoud.archive .

# 2. Import in Atlas (met een tijdelijke mongo-container, je hoeft niets te installeren)
docker run --rm -v "${PWD}:/data" mongo:8.0 mongorestore --uri "<atlas-url>" --archive=/data/onderhoud.archive
```

Gebruik `--archive=bestand` en niet `> bestand`: PowerShell verminkt binaire uitvoer bij `>`.
Bevat je wachtwoord tekens als `@ : / ? # %`, zet die dan om ("URL encode"), anders klopt de URL niet.
Verwijder `onderhoud.archive` daarna: `*.archive` staat in `.gitignore`, maar het bestand bevat al je gegevens.

## 3. Google Cloud Run (backend)

### 3a. Project en budget
1. Ga naar **console.cloud.google.com** en maak een **nieuw project**, bijvoorbeeld `onderhoud`.
   Een apart project houdt kosten en rechten los van al het andere.
2. Koppel een factuuraccount (Google vraagt een betaalmethode; binnen het gratis tegoed betaal je niets).
3. **Billing → Budgets & caps → Create budget**, met **Spend cap enforcement**:
   - Scope: dit project, dienst **Cloud Run**
   - Bedrag: **€1** per maand
   - Meldingen bij **50%, 90% en 100%** per e-mail

   Bij het bereiken van de cap pauzeert Google Cloud Run tot de volgende maand (of tot je de cap
   verhoogt); de app geeft dan een foutmelding.
4. Cloud Build en Artifact Registry (bouwen en bewaren van je container) kunnen niet onder een cap.
   Maak daarvoor een tweede budget: **Alerts only**, **€1**, scope het hele project, alle diensten,
   met dezelfde meldingen. De instellingen in 3b houden de kosten verder laag.

### 3b. Service aanmaken
1. **Cloud Run → Create service** (of "Deploy container").
2. Kies **Continuously deploy from a repository** → **Set up with Cloud Build**:
   - Koppel GitHub en kies `RubenProgramming/HomeMaintenance`, branch `^main$`.
   - Build type: **Dockerfile**, bronlocatie `/backend/Dockerfile`.
     Google zet hiervoor zelf de benodigde onderdelen aan (Cloud Build, Artifact Registry); bevestig dat.
3. Service:
   - Naam: `onderhoud-backend`
   - Regio: **europe-west4** (Nederland) of **europe-west3** (Frankfurt, dicht bij Atlas)
   - Authentication: **Allow unauthenticated invocations** (Cloudflare moet erbij kunnen;
     de geheime sleutel houdt anderen buiten)
4. **Kosten laag houden** (onder *Container(s), Volumes, Networking, Security* / *Revision scaling*):
   - Billing / CPU allocation: **Request-based** (alleen rekenkracht tijdens een verzoek)
   - Minimum instances: **0**
   - Maximum instances: **1**
   - Memory: **512 MiB**, CPU: **1**
   - Container port: laat staan; Cloud Run geeft de poort mee in `$PORT` en de Dockerfile luistert daarop.
5. **Variables & Secrets → Environment variables**:
   - `MONGO_URL` = de Atlas-URL uit stap 1
   - `APP_SLEUTEL` = een lange willekeurige sleutel, bijvoorbeeld uit
     `python -c "import secrets; print(secrets.token_urlsafe(32))"`
6. **Create**. Na een paar minuten staat er bovenaan een adres als `https://onderhoud-backend-xxxx.europe-west4.run.app`.
7. Controleer:
   - `https://<cloud-run-adres>/` → `{"status":"ok"}`
   - `https://<cloud-run-adres>/tasks` → **401 "Geen toegang"**. Dat is goed: zonder sleutel mag niemand erbij.
   - **Logs**: `Application startup complete`. Eventuele WAARSCHUWING-regels over schema's zijn onschuldig (zie stap 1).

### 3c. Oude images opruimen (optioneel)
Elke deploy maakt een container-image in **Artifact Registry**. Zet bij de repository een
**cleanup policy** die alleen de laatste paar versies bewaart, zodat de gratis opslag niet volloopt.

## 4. Cloudflare Pages (frontend)
1. **Workers & Pages → Create → Pages → Connect to Git** → kies `HomeMaintenance`.
2. Build-instellingen:
   - Production branch: `main`
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Build output directory: `dist`
3. **Settings → Variables and Secrets** (voor Production):
   - `BACKEND_URL` = het Cloud Run-adres, inclusief `https://`
   - `APP_SLEUTEL` = dezelfde sleutel als op Cloud Run, als type **Secret**
4. **Deployments → Retry deployment**: variabelen gelden pas na een nieuwe deploy.

De map `frontend/functions/` wordt door Cloudflare automatisch als "Pages Functions" gebruikt:
daardoor werkt `/api/...` op hetzelfde adres als de app. Klopt een instelling niet, dan geeft
`/api/...` een leesbare melding (bijv. "BACKEND_URL ontbreekt of is geen volledig adres").

## 5. Cloudflare Access (inloggen)
Zonder deze stap kan iedereen met de link je app gebruiken. Doe dit dus vóór je de link ergens deelt.

1. Open **Zero Trust** in het Cloudflare-dashboard (gratis plan; kies een teamnaam).
2. **Access → Applications → Add an application → Self-hosted**.
   - Domein: `<project>.pages.dev` (pad leeg laten, dan valt `/api` er ook onder)
   - Session duration: bijvoorbeeld 1 maand
   - Policy: **Allow**, met **Include → Emails** = jouw e-mailadres
   - Inlogmethode: **One-time PIN** (je krijgt een code per mail)
3. In **Pages → je project → Settings**: zet ook de access policy voor *preview deployments* aan,
   anders zijn de previewadressen (`<hash>.<project>.pages.dev`) wél open.

### 5a. Samen gebruiken
In de app: **Instellingen → Huishouden → Inloggen aanzetten**. Vanaf dan kijkt de backend wie er inlogt.
Cloudflare stuurt daarvoor bij elk verzoek een ondertekend bewijs mee; `backend/kern/wie.py` controleert het.
Er is niets in te stellen: het team en de app staan in het bewijs en worden bij het aanzetten bewaard.

Iemand erbij:
1. Zet het e-mailadres in Cloudflare bij dezelfde policy (**Access → Applications → je app → Policies**).
2. Maak in de app een uitnodiging en stuur de link.

Laat niemand toe vóór inloggen aan staat: tot dan ziet iedereen die binnenkomt alles.

Kom je er niet meer in, bijvoorbeeld omdat je de Access-app opnieuw hebt gemaakt? Zet op Cloud Run de
variabele `INLOGGEN` op `uit`. Dan is iedereen die Cloudflare binnenlaat weer de eerste persoon, ook je
huisgenoot. Haal daarom eerst andere adressen uit de policy. Verwijder daarna in Atlas, in de verzameling
`instellingen`, het document `inloggen`, haal de variabele weer weg en zet inloggen opnieuw aan.

## 6. Testen
Open `https://<project>.pages.dev` op je telefoon → code uit je mail invullen → de app.
De eerste keer na een tijdje stilte duurt het een paar seconden (Cloud Run start dan op).
Tip: "Zet op beginscherm" in je browser, dan opent hij als een app.

## 7. Pushmeldingen op je telefoon
Elke ochtend om 08:00 een melding als er die dag iets moet of iets te laat is, en een aparte
melding twee weken voor de opzegdeadline van een contract en op de einddatum, en in de eerste week
van februari en maart een herinnering als er voor de belasting nog stukken verwacht worden
(`backend/kern/meldingen.py`; wat er gemeld wordt staat per module in `melding.py`). Wat er die ochtend verstuurd is,
staat in de logs van Cloud Run (zoek op `Dagelijkse melding`). Het sleutelpaar voor pushmeldingen maakt de backend zelf aan en
bewaart het in Atlas (collectie `instellingen`); daar hoef je niets voor in te stellen.

### 7a. Dagelijkse trigger: Cloud Scheduler
Cloud Run slaapt als er niemand is, dus iets moet hem elke ochtend wakker maken.
1. **Cloud Scheduler → Create job** (in hetzelfde project; de eerste 3 taken zijn gratis).
   - Naam: `dagelijkse-melding`
   - Regio: dezelfde als Cloud Run, bijvoorbeeld `europe-west1`
   - Frequency: `0 8 * * *`
   - Timezone: **Europe/Amsterdam**
2. Execution:
   - Target type: **HTTP**
   - URL: `https://<cloud-run-adres>/push/dagelijks`
   - HTTP method: **POST**
   - Headers: `X-App-Sleutel` = dezelfde sleutel als `APP_SLEUTEL` in Cloud Run
   - Auth header: **None**
3. **Create**, en dan bij de taak **Force run** om te testen. In de logs van Cloud Run zie je het
   verzoek; staat er vandaag niets op de planning, dan antwoordt de backend met `"taken": 0` en komt
   er (terecht) geen melding.

### 7b. Op je telefoon
- **iPhone**: open `https://<project>.pages.dev` in **Safari**, log in, tik op **Delen**
  (vierkant met pijl) → **Zet op beginscherm**. Open de app vanaf het beginscherm, ga naar
  **Instellingen → Meldingen aanzetten** en sta meldingen toe. (Vanuit een gewoon Safari-tabblad
  kan het niet; dat is een beperking van iOS.)
- **Android**: open de site in **Chrome**, log in, kies in het menu **App installeren** (of
  "Toevoegen aan startscherm"), en zet daarna in **Instellingen** de meldingen aan.
- Tik op **Testmelding sturen** om te zien of het werkt.

Het icoon en het manifest staan achter Cloudflare Access; de app vraagt ze op met je inlog-cookie
(`crossorigin="use-credentials"` in `index.html`). Verloopt je Access-sessie, dan vraagt de app
gewoon opnieuw om de code uit je mail; de meldingen blijven intussen doorkomen.

### 7c. Widget op je iPhone
Een webapp kan geen widget maken, de gratis app **Scriptable** wel. **Instellingen → Widget maken** geeft een
script met de stappen erbij. Je hoeft niets in te stellen in Cloudflare of Google.

Met **Knop voor nieuwe taak** staat er ook hoe je een opdracht maakt in de app Opdrachten van Apple. Die toont een
invoerveld over je beginscherm en geeft de taak door aan hetzelfde script.

Speel je het script zelf af in Scriptable, dan kun je kiezen voor **Doorzichtige achtergrond**. Een widget van Scriptable
kan niet echt doorzichtig zijn: het script knipt een stuk uit een schermafdruk van je lege beginscherm. Die foto blijft op
je iPhone.

Een widget komt niet langs de inlogpagina. Hij praat daarom rechtstreeks met Cloud Run, met een eigen code
(`backend/kern/widget.py`). Die code opent alleen `/widget/onderhoud` (de namen van je taken en apparaten en wanneer
ze moeten) en `/widget/lijstjes` (de open taken op je algemene lijst lezen, en er een bij zetten). Wijzigen, afvinken
en verwijderen kan er niet mee. Een code van vóór de lijstjes opent alleen het onderhoud. Eén code per persoon; een nieuwe maakt de vorige ongeldig, en intrekken kan bij Instellingen.
Haal je iemand uit de policy van Cloudflare Access, dan blijft de widget van die persoon werken tot die hem intrekt
of het veld `widget` in de verzameling `users` weg is.

## 8. Handleidingen laten lezen door Claude (optioneel)
De app kan een handleiding (PDF) bewaren en tonen; dat werkt zonder extra instellingen.
Voor **Onderhoud voorstellen** (Claude haalt onderhoud, merk, model en specificaties uit de PDF)
is een API-sleutel van Anthropic nodig. Die staat los van een Claude Pro-abonnement.
Dezelfde sleutel gebruikt **Uit polis invullen** bij Vaste lasten: Claude leest een polis of
contract (PDF) en vult het formulier in. Het document zelf bewaren werkt ook zonder sleutel.
En bij **Financiën**: Claude leest een arbeidscontract (PDF) en vult je loondienst in, en leest een
jaaropgave, kwitantie of foto daarvan voor de aangifte.

Elk jaar in december: zet de nieuwe tarieven en heffingskortingen van belastingdienst.nl in
`TARIEVEN` (`backend/modules/inkomen/regels.py`). Zonder die cijfers toont de app voor dat jaar geen netto.
Zet het heffingsvrij vermogen en de drempel voor schulden (box 3) in `BOX3_GRENZEN`
(`frontend/src/modules/aangifte/invulregels.js`).

1. Ga naar **console.anthropic.com**, maak een account en zet onder **Billing** wat tegoed
   (een paar euro is genoeg: één handleiding kost met Sonnet ongeveer € 0,05–0,10).
   Zet daar ook een **maandlimiet**, dan kan het nooit uit de hand lopen.
2. **API Keys → Create key**, bijvoorbeeld `onderhoud-app`. Kopieer hem direct; je ziet hem maar één keer.
3. Cloud Run → je service → **Edit & deploy new revision → Variables & Secrets**:
   - `ANTHROPIC_API_KEY` = de sleutel (het liefst via **Reference a secret** uit Secret Manager)
   - optioneel `HANDLEIDING_MODEL` = een ander model (standaard `claude-sonnet-5-5`)
4. Lokaal: zet `ANTHROPIC_API_KEY=...` in `.env` in de projectmap en herstart met
   `docker compose up -d backend`.

Ruimte: een handleiding van 200 pagina's is al gauw 5–10 MB. Het gratis Atlas-cluster heeft 512 MB,
dus zo'n vijftig dikke handleidingen. Daarna is een ander plan of opslag (bijv. Cloud Storage) nodig.

## 9. Back-up
Het gratis Atlas-cluster maakt zelf geen back-ups. In de app staat bij **Instellingen → Back-up** een
knop die alles in één zip zet, ook documenten en foto's (`backend/kern/backup.py`). Bewaar die zip op een
veilige plek: er staan al je gegevens in, zonder wachtwoord erop.

Gebruiken meer mensen de app, dan zit in je back-up alles van het huis en je eigen financiën, niet die van
een ander. Terugzetten vervangt dan ook alleen dat deel. Dat kan zolang je nog in hetzelfde huishouden zit.

Terugzetten gaat vanaf je computer, met Docker aan. Zet de zip in de projectmap. Eerst alleen controleren:

```powershell
docker build -t onderhoud-backend ./backend
docker run --rm -v "${PWD}:/data" onderhoud-backend python terugzetten.py /data/mijn-huis-2026-12-23.zip
```

Klopt het overzicht, voeg dan het adres van de database en `--vervang` toe. Alles in de database wordt
dan vervangen. Wat er stond, komt eerst in `voor-terugzetten-….zip` in dezelfde map.

```powershell
docker run --rm -v "${PWD}:/data" -e MONGO_URL="<atlas-url>" onderhoud-backend python terugzetten.py /data/mijn-huis-2026-12-23.zip --vervang
```

Start daarna de backend opnieuw (Cloud Run: **Edit & deploy new revision → Deploy**), zodat de
indexen er weer zijn. Oefen het gerust eerst op je lokale database.

## Later
- **Eigen domein** (±€10/jaar): toevoegen in Pages → Custom domains en daarna in Access.
- **Eigen server thuis**: zelfde `docker compose`, met Cloudflare Tunnel of Tailscale ervoor.
