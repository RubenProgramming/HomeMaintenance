## Database starten (vanuit de projectmap):
```powershell
docker compose up -d
```

## Backend starten:
```powershell
.venv\Scripts\Activate.ps1
cd backend
fastapi dev main.py
```

## Frontend starten:
```powershell
cd frontend
npm install
npm run dev
```

## Daarna bereikbaar op:
- App: http://localhost:5173
- API-documentatie: http://127.0.0.1:8000/docs

De frontend praat met de backend via `/api/...`; Vite stuurt dat door naar poort 8000 (zie `frontend/vite.config.js`).

### Opbouw
De app bestaat uit een kern en modules (Mijn huis, Vaste lasten, Vermogen, Inkomen, Aangifte). Hoe dat
werkt en hoe je een module toevoegt staat in `docs/modules.md`.
```
backend/
  kern/               database, bestanden, Claude, labels, meldingen, back-up
  modules/<naam>/     alles van één module: routes, gegevens, rekenregels, melding, leesfuncties

frontend/src/
  App.jsx             welke URL toont welke pagina; AppShell.jsx is het frame eromheen
  api.js              ophalen en foutmeldingen, plus de aanroepen van de kern
  modules/<naam>/     alles van één module: pagina's, formulieren, aanroepen, rekenregels
  ui/                 gedeelde bouwstenen met eigen .css: Sheet, Rij, Melding, ...
  ui/tokens.css       alle kleuren, maten en tijden (donker + licht)
  hooks/ utils/       gedeeld: useApi (laden/fout/herladen), datums, bedragen, ...
  pages/              schermen die niet bij één module horen
```
Ontwerpkeuzes staan in `docs/ui-design.md`. Onderdelen met het label "Binnenkort"
wachten nog op backend-functionaliteit (zoek in de code op `binnenkort`).

## Tests
De rekenregels voor vaste lasten, inkomen, vermogen en belasting hebben tests (zonder database: de backend-tests
gebruiken mongomock, een MongoDB in het geheugen).
```powershell
.venv\Scripts\Activate.ps1
pip install -r backend/requirements-dev.txt
cd backend
pytest
```
```powershell
cd frontend
npm test
```
Ze draaien ook bij elke push en pull request (`.github/workflows/tests.yml`).

## Database bekijken
```powershell
docker exec -it onderhoud-mongo mongosh -u admin -p geheim
```

Daarna in mongosh: `use onderhoud`