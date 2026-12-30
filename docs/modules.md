# Modules

De app bestaat uit een **kern** en **modules**. De kern doet wat elke module nodig heeft: de database,
bestanden, Claude, labels, meldingen, de back-up. Een module is één onderwerp: Mijn huis, Vaste lasten,
Vermogen, Inkomen, Aangifte, Mijn situatie, Toeslagen, Lijstjes. Alles van een module staat bij elkaar, in de backend en in de app onder
dezelfde naam.

```
backend/kern/                 gedeeld door alle modules
backend/modules/<naam>/       module.py      aanmelden: routes, verzamelingen, melding, leesfuncties
                              gegevens.py    verzamelingen, schema's, indexen, omzettingen
                              modellen.py    wat de app mag insturen
                              regels.py      de rekenregels
                              route.py       de adressen (endpoints)
                              melding.py     wanneer er 's ochtends een pushmelding komt
                              lezen.py       wat je de module kunt vragen (voor de AI-agent)

frontend/src/ui hooks utils   gedeeld door alle modules
frontend/src/modules/<naam>/  module.js      aanmelden: pagina's en oude adressen
                              tegel.js       de tegel op Mijn financiën
                              api.js         aanroepen naar de backend
                              regels.js      rekenen en teksten, met regels.test.js ernaast
                              *.jsx          pagina's, panelen en formulieren
```

Een module heeft alleen de bestanden die hij nodig heeft. Een groot onderwerp mag meer bestanden hebben
(Mijn huis heeft `apparaten.py`, `taken.py` en `logboek.py` in plaats van één `route.py`).

## Een module toevoegen

1. Maak `backend/modules/<naam>/` met een `module.py` met daarin `MODULE = Module(...)`. Wat erin kan
   staat in `backend/kern/module.py`.
2. Zet hem in de lijst in `backend/modules/__init__.py`. Bij de volgende start maakt de backend de
   verzamelingen en indexen aan, en doen de adressen, de melding, de back-up en de leesfuncties mee.
   Begint een huishouden met iets, zoals een lijst ruimtes, zet dat dan in `beginwaarden`.
3. Maak `frontend/src/modules/<naam>/` met een `module.js` en zet hem in `frontend/src/modules/index.js`.
4. Hoort hij bij Mijn financiën: maak een `tegel.js` en zet hem in `frontend/src/modules/tegels.js`.

## Afspraken

De tests bewaken deze afspraken (`backend/tests/test_modules.py` en `frontend/src/modules/modules.test.js`).

- **Een verzameling hoort bij één module.** Een andere module vraagt het aan die module en kijkt niet
  zelf in de database. Wat hij mag vragen staat in een eigen bestand, zoals `modules/vermogen/rekeningen.py`.
- **Elk gegeven hoort bij een huishouden.** Maak een verzameling met `EigenVerzameling(db["naam"])` en
  bestanden met `EigenOpslag(db, "naam")` (`backend/kern/huishouden.py`). Die zoeken, wijzigen en
  verwijderen vanzelf alleen binnen het huishouden van wie de app gebruikt. `tests/test_huishouden.py`
  probeert via elk adres bij de gegevens van een ander te komen. Zet in `vul()` ook iets van je nieuwe
  module, en in `LIJVEN` wat je adressen verwachten.
- **Gaat iemand uit huis**, dan kiest die wie de apparaten houdt (`backend/kern/samenwonen.py`). Bij "iedereen" maakt
  `kern/kopie.py` een kopie van alle verzamelingen van het huishouden en past elke verwijzing met een `_id` aan. Een nieuwe
  verzameling van het huishouden gaat vanzelf mee, zolang verwijzingen een `ObjectId` of hetzelfde als tekst zijn.
- **Alles over geld is van één persoon.** Zet er `persoonlijk=True` bij, en noem de verzameling in `module.py`
  bij `persoonlijk`. Dan ziet ook een huisgenoot er niets van. Mag iemand iets delen, gebruik dan
  `backend/kern/delen.py`: `deel_route` voor de knop, `namens_eigenaar` op de router, `alleen_eigenaar` bij
  weggooien, en `zichtbaar` of `van_iedereen` in lijsten. De rekenregels werken altijd met de gegevens van
  één persoon en hoeven niets van delen te weten. Aangifte is van ieder apart en kun je niet delen. In de app
  doen `hooks/useDelen.js` en `ui/VanWie.jsx` de rest.
- **Lijstjes** (`modules/lijstjes`) zijn ook van één persoon en te delen. De taken staan in de lijst zelf en gaan dus mee. Wie een
  lijst ziet mag erin toevoegen, wijzigen en afvinken; de lijst verwijderen mag alleen de eigenaar. Iedereen heeft één algemene lijst (`main`).
  Onderhoud aan apparaten hoort hier niet: dat staat bij Mijn huis.
- **Bestanden gaan via `Bijlagen`** (`backend/kern/bestanden.py`). Maak er in `gegevens.py` één aan, zoals
  `polissen = Bijlagen("contract", documenten)`, en gebruik `bewaar`, `van`, `stuur` en `alles_weg`. Wat er van
  een bestand bekend is staat in `files`, nooit in het contract of apparaat zelf.
- **Keuzelijsten staan in `labels`** (`backend/kern/labels.py`): `lijst_van("room")` is één lijst. Bewaar het
  `_id` van een label, niet de naam; `label_id` en `namen_van` zetten het om voor de app.
- **Hoort er elk jaar iets van je module bij Aangifte?** Geef dan in `module.py` een `Bron` op (`bronnen`). Die
  zegt welke posten er voor een jaar zijn (`Post`, zie `backend/kern/module.py` en `modules/lasten/aangifte.py`);
  Aangifte zet ze klaar en houdt ze bij. In de post staat waar hij van is: `source {type, id}`.
- **Een stand staat in `balances`** (`modules/vermogen/standen.py`): per rekening hoogstens één bedrag per dag.
  Aangifte laat de stand op 1 januari en 31 december zien via `modules/aangifte/box3.py`, maar bewaart hem niet
  zelf. De stand op 31 december en die op 1 januari erna zijn hetzelfde getal.
- **Geld dat binnenkomt of weggaat staat in `transactions`** (`backend/kern/boekingen.py`). Maak er in `gegevens.py`
  één aan, zoals `zzp_boekingen = Boekingen("business")`. Een koppeling met een bank of boekhouding vult `origin` en
  `externalId` in, dan komt dezelfde boeking er maar één keer in.
- **Een melding die maar één keer mag komen** heeft een sleutel (`Melding.sleutels`). Kijk met `al_verstuurd()`
  (`backend/kern/verstuurd.py`) wat er al geweest is. De kern onthoudt de rest in `notifications`.
- **Wie er in huis wonen staat in `people`** (`backend/kern/personen.py`): naam, geboortedatum, kind of volwassene. Vraag
  het met `wie_er_zijn()` en laat het in de app invullen met `ui/Personen.jsx`, nooit nog een keer in je eigen module.
  Het is van het huishouden, dus zet er niets over geld bij.
- **Wat iemand over zichzelf vertelt staat in Mijn situatie** (`modules/situatie`, bij Instellingen): partner, koop of huur.
  Vraag het met `mijn_situatie()` en `heeft_toeslagpartner(jaar, mensen)`, en laat het niet nog een keer invullen in je eigen
  module. Inkomen en vermogen horen daar niet: die komen uit Inkomen en Vermogen (`inkomen_in`, `box3_op_1_januari`).
- **Bedragen van de overheid staan in `rules`**, per jaar en met de bron. Geef ze in `module.py` op als `jaarregels`
  (`backend/kern/jaarregels.py`, voorbeeld in `modules/toeslagen/bedragen.py`). Ze gelden voor iedereen. Bij het starten
  komen ze uit de code in de database, dus wijzig ze daar. Elk najaar komt er een jaar bij, met rekenvoorbeelden in de tests.
- **Een advies reken je elke keer opnieuw uit.** In `insights` (`backend/kern/adviezen.py`) staat alleen wat iemand ermee
  deed, met de uitkomst, gegevens en regels van toen. Zeg altijd waarom, welk gegeven nog mist en waar iemand het kan nakijken.
  We informeren over regels; een product van een bank of verzekeraar aanraden doen we niet (daar is een vergunning voor nodig).
- **Een widget komt alleen bij wat in `OPEN_MET_CODE` staat** (`backend/kern/widget.py`). Die adressen staan open voor
  internet, met een code per persoon in plaats van de inlog. Zet er niets over geld bij, en niets dat iets wijzigt of
  weggooit wat er al staat. Komt er iets bij, geef het dan een eigen recht: bestaande codes krijgen dat niet vanzelf.
  Het script zelf staat in `frontend/src/widget`; het draait in de tests op een namaak van Scriptable.
- **De kern kent geen modules.** Hij loopt de lijst langs en gebruikt wat ze zelf opgeven. In de app
  geldt dat voor `ui`, `hooks`, `utils` en `api.js`. Wat twee modules nodig hebben, gaat naar de kern.
- **Een omzetting draait precies één keer.** Verandert de vorm van bestaande gegevens, zet dan een functie
  in `OMZETTINGEN`. De naam ervan komt in de verzameling `meta`, dus verander die naam later niet. Kan het ook veilig vaker, zet het
  dan in `klaarzetten` of `beginwaarden`: dan komt ook mee wat de vorige versie tijdens een update nog bewaart,
  en is een oude back-up terug te zetten. Zo gaan de oude velden voor bestanden (`document`, `documents`, `manual`,
  `files`, `attachments`), namen (`locations`, `category`), verstuurde meldingen (`notified`) en de herkomst van een
  post (`contractId`, `jobId`, `businessId`, `accountId`, `sourceId`), standen (`balances` in een rekening, `amount` en `box3.endValue` in een post van een rekening) en boekingen
  (`entries`) over. Ze staan er nog, maar niets leest ze meer. `movedBalances` en `movedEntries` onthouden wat al over is.
  Alleen `location`, `documents` en `entries` krijgen nog een waarde, omdat het oude schema ze verplicht. Ze mogen weg als deze versie een tijd goed draait.
- **Adressen in de app blijven werken.** Verhuist een pagina, zet het oude adres dan bij `verhuisd`.
- **In `frontend/src/modules` geen twee bestanden waarvan de naam alleen in hoofdletters verschilt**
  (`belasting.js` naast `Belasting.jsx`): op Windows en macOS pakt de app dan de verkeerde.

## Leesfuncties

Een leesfunctie is een vraag die een module kan beantwoorden, zoals `vaste_lasten` of `vermogen`. De
AI-agent krijgt straks alleen deze functies en komt zelf nooit in de database. Daarom:

- alleen lezen, nooit iets veranderen;
- bedragen in euro's en datums als JJJJ-MM-DD (`backend/kern/lezen.py`);
- de code rekent, de agent vertelt: geef het totaal mee in plaats van losse regels om op te tellen;
- een uitleg in gewone taal, want daarop kiest de agent welke functie hij gebruikt.

Ze zijn er nu alvast, maar nog niet van buiten te bereiken.
