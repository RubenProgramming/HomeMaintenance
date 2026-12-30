# UI-ontwerp "Mijn huis"

Tweede herontwerp (2026-12-06), opnieuw opgebouwd vanaf het fundament. Gekozen uit drie
richtingen en daarna gemengd: het warme thema van "Woonboek", de apparaattegels van
"Tegelhuis" en de Klaar-kaart van "Apparaatkaarten". Functies en flows komen uit
[ui-requirements.md](ui-requirements.md).

## Uitgangspunten
- **Gevoel:** warm en persoonlijk, als een woonboek over je eigen huis. Geen zakelijk dashboard.
- **Per apparaat, niet per taak:** je ziet je apparaten en per apparaat of er iets achterstallig is.
  Er is geen apart takenscherm meer.
- **Eén duim:** de dringendste klus staat bovenaan met één grote knop "Klaar".
- **Simpel:** drie plekken, Mijn huis, Mijn financiën en Lijstjes. Toevoegen doe je met de "+" op de pagina zelf.

## Visuele taal
| Onderwerp | Keuze |
|---|---|
| Thema | **Licht (papier, crème #f4eee4)** is de basis, donker heet "espresso". Schakelaar Systeem / Licht / Donker blijft. |
| Kleur | Elke kleur betekent één ding. Inkt (donkerbruin) voor tekst en de tabbalk, **terracotta** alleen voor knoppen, links en wat je gekozen hebt. Status: te laat = **dieprood** (volle kleur alleen op de kaart met de knop Klaar; tegels en rijen krijgen een lichte tint), deze week = oker, in orde = olijf, geen onderhoud = gestippelde rand + blauwgrijs. |
| Typografie | **Fraunces** (serif, variabel) voor titels, apparaatnamen en kaarten; **Figtree** voor de rest. Beide lokaal via npm (`@fontsource-variable/*`). Zeven groottes: 13 label, 14 bijschrift en knop, 16 tekst, 18 naam en kopje, 22 sectiekop, 28 paginatitel op mobiel, 36 hoofdcijfer. Nooit een losse `font-size`. |
| Contrast | Alle tekst minstens 4,5:1 op elk vlak, in licht en donker. |
| Ruimte | Stappen van 4px (`--r-*`), met `--in-kaart`, `--tussen-kaarten` en `--tussen-delen` als vaste afstanden. |
| Iconen | Heroicons, drie maten (16, 20, 24). Gevuld in rijen en knoppen, lijn in navigatie en tegels. |
| Vorm | Zacht en rond: vier afrondingen: kaarten 22px, blokken in een kaart 14px, velden 10px, knoppen als pil. Geen randen maar een zachte schaduw op kaarten. |
| Soortkleuren | Aardetinten per categorie (`ui/categorieIconen.js`), getint in een rond-vierkant icoonvakje. |
| Bouwstenen | Knoppen: `.btn--primair` (één per scherm), `.btn`, `.btn--stil`; verwijderen is `.btn--weg`, en `.btn--gevaar` alleen in het bevestigingsvenster. Lijsten: `ui/Rij.jsx` (`Rij`, `GroepKop`, `Label`), behalve taken (`ui/TaakRij.jsx`). Alles naast elkaar op `/bouwstenen`. |
| Verwijderen | Niet terug te draaien: `ui/VerwijderSheet.jsx`, met wat er verdwijnt en zo nodig een minder definitieve tip. Wel terug te draaien (taak, losse boeking, bonus, stand, bedrag): meteen, met "Ongedaan maken" in de melding. Nooit `window.confirm`. |
| Formulieren | Titel "… toevoegen" of "… bewerken", knoppen via `ui/FormVoet.jsx`: Annuleren en Toevoegen (nieuw) of Opslaan (bestaand). Kiezen in een formulier is een dropdown; een keuze die meteen iets doet staat in `ui/KeuzeLijst.jsx`. |
| Paginakop | Elke pagina gebruikt `ui/Kop.jsx` (bij Mijn financiën via `FinKop`). Balk: links terug, of de datum op een beginpagina; rechts het oogje en op een beginpagina het tandwiel. Daaronder de titel met rechts de plus of het menu. Terug (`ui/TerugLink.jsx`) brengt je naar de plek waar je was. |
| Paneel of pagina | Iets waar je vaker naar terugkomt (apparaat, rekening, werkgever, contract) heeft een eigen pagina. Iets wat je even doet of bekijkt (taak, stuk voor de aangifte, elk formulier) opent als paneel. |
| Bedragen | Hoofdcijfers en tegels in hele euro's, losse posten met centen. Altijd via `euro()` en `procent()` in `utils/geld.js`: "− € 120" en "+ 3,1%", met een echt minteken. |
| Tikvlak | Minstens 44px op de telefoon. Kleine iconen krijgen `.tikruim`. Velden blijven bewust 40px hoog. |
| Animatie | Kaarten en tegels komen gestaffeld binnen, knoppen veren bij indrukken. Uit bij `prefers-reduced-motion`. |
| Techniek | Gewone CSS met tokens (`ui/tokens.css`); dezelfde variabelenamen als eerst, zodat elk component het thema volgt. |

## Schermen
| Scherm | Indeling |
|---|---|
| Navigatie | Mobiel: **zwevende balk** (pil) onderin met Mijn huis · Mijn financiën · Lijstjes, het icoon boven de naam; instellingen achter het tandwiel bovenin. Desktop: dezelfde drie in de balk bovenaan, met het tandwiel rechts. |
| Mijn financiën | Tegels met het belangrijkste cijfer: Inkomen, Vermogen, Vaste lasten. Aangifte is geen bedrag maar iets om af te maken: die tegel toont een balkje (`ui/Voortgang.jsx`, "3 van 8 binnen"). Box 2 is een kleine regel eronder. Doorklikken gaat van groot naar klein: Vermogen (rij per groep) → groep (lijst) → één rekening op een eigen pagina. Het oogje verbergt alle bedragen. |
| Inkomen en Vermogen | Zelfde opbouw: hoofdcijfer, lijst, en daaronder het overzicht per jaar. |
| Vaste lasten | Een kop met totaal alleen boven een categorie met meer dan één contract; de rest staat bij elkaar met de categorie in de rij. "Per maand" staat alleen bovenaan. |
| Rekening, werkgever, ZZP, contract | `ui/DetailPagina.jsx`: hoofdcijfer, wat je er het vaakst doet als knop, de onderdelen als kaarten, en alles om na te lezen in één kaart (`ui/Gegevens.jsx`). Bewerken en verwijderen zitten in het ⋯-menu naast de titel, net als bij een apparaat. |
| Aangifte en invullijst | Bovenaan hoe ver je bent, daaronder wat nog nodig is. Boven een post hooguit één melding (het belangrijkste eerst); waar een bedrag vandaan komt is een gewone regel eronder. |
| Instellingen | Weergave, meldingen, en ruimtes en categorieën als ingeklapte lijsten met het aantal erbij. |
| Breed scherm | Inhoud hooguit 1080px. Vanaf 900px twee kolommen (`.kolommen` in `basis.css`): hoofdzaak links, naslag of jaaroverzicht rechts. Op een telefoon onder elkaar, in de volgorde van de code. |
| Mijn huis (start) | Datum, titel "Mijn huis" en één zin hoe het huis ervoor staat. Daaronder de **Klaar-kaart** (`modules/huis/KlaarKaart.jsx`): de dringendste klus (te laat of deze week) met **Klaar** en **Later**, "1 van 3" om door te bladeren. Niets dringends: groene kaart "Alles is bij" met de volgende klus. Dan alle **apparaattegels** (`ui/HuisTegel.jsx`), gesorteerd op urgentie, te laat met een lichte tint en een uitroepteken, met een "+ Apparaat"-tegel en onderaan een link naar het archief. |
| Apparaatpaneel | Tik op een tegel: sheet met de volgende klus (`modules/huis/KlusKaart.jsx`: Klaar, Later en een ⋯-menu), handleiding en links, overige taken, "+ Taak" en door naar de apparaatpagina. |
| Planning | Alle taken per tijdvak. Op een telefoon staat onder de taak alleen het apparaat; ruimte en interval staan er op een breed scherm bij, en altijd in het taakoverzicht. |
| Apparaatpagina | Bovenaan Onderhoud: de volgende klus als dezelfde `KlusKaart`, de overige taken als lijst eronder, zodat elke klus er één keer staat. Dan links en handleiding (nog geen: één regel), logboek als tijdlijn met de totale kosten, gegevens en bestanden. |
| Lijstjes | Bovenaan de algemene lijst, met een veld om meteen iets toe te voegen en de eerste zes taken. Daaronder (breed: rechts) de andere lijstjes met hoeveel er open staat. Een lijstje heeft een eigen pagina; wat af is staat daar ingeklapt onder "Afgerond". Volgorde: vandaag en te laat altijd eerst, daarna nieuwste, oudste of alfabetisch (dropdown, per lijstje onthouden). Tik op een taak om stappen af te vinken, of datum, notitie of lijstje te wijzigen; in de lijst staat "1 van 3 stappen". |
| Archief | `/archief`: dezelfde tegels voor gearchiveerde apparaten; tik = apparaatpagina (terugzetten of definitief verwijderen). |
| Toevoegen ("+") | Ongewijzigde flow (rondgang per ruimte of taak bij bestaand apparaat), in de nieuwe stijl. |

## Laden, leeg en fout
- **Laden:** grijze vormen op de plek van wat er komt (`LijstLaden`, `TegelsLaden`), pas na 0,3 seconde.
- **Leeg:** zeg wat hier hoort te staan en geef een knop om verder te gaan (`LijstLeeg`).
- **Fout:** een Nederlandse zin zonder techniek, met "Opnieuw proberen" (`LijstFout`, teksten in `utils/verbinding.js`). Geeft de app geen antwoord terwijl er internet is, dan laadt die knop de hele pagina opnieuw: zo kom je weer langs de inlogpagina als je bent uitgelogd.
- **Verversen mislukt:** wat er stond blijft staan, met een balk erboven dat het verouderd kan zijn.
- **Pagina kan niet openen** (bijvoorbeeld net na een nieuwe versie): `ui/Vangnet.jsx` in plaats van een wit scherm.
- **Beweging:** alles gaat uit bij "minder beweging", ook soepel scrollen.

---

# Vorige ontwerp (2026-10-28, vervangen)

Uitkomst van het ontwerp-interview (2026-10-28). Functies en flows komen uit
[ui-requirements.md](ui-requirements.md); dit document gaat over hoe het eruitziet en is ingedeeld.

## Uitgangspunten
- **Gevoel:** zoals Linear / Stripe Dashboard. Zakelijk, strak, geen gloed, verlopen of decoratie.
- **Frictieloos:** het scherm laat direct zien wat er moet, één tik doet het.

## Visuele taal
| Onderwerp | Keuze |
|---|---|
| Thema | **Donker** is het hoofdontwerp, er is een lichte variant. Schakelaar: Systeem → Licht → Donker (standaard Systeem). |
| Accent | **Indigo/violet**, alleen voor primaire acties, focus en actieve navigatie. |
| Statustaal | Elke status heeft vaste kleur + icoon (`ui/status.js`): Te laat = rood + uitroepteken, Deze week = amber + klok, Deze maand/Later = neutraal + kalender. Te laat krijgt ook een rode streep en tint over de rij. |
| Groepskop | Getint in eigen kleur met een streep links van 3px: neutrale groepen (ruimtes, deze maand) in het accent, statusgroepen in hun statuskleur. |
| Info | Blauw (`--kl-info`) + puzzelstukje = "er ontbreekt iets" (onvolledig). Amber is alleen voor tijd. |
| Apparaattegel | Vierkantje vooraan elk apparaat in een eigen kleur per soort: icoon van de categorie (Instellingen), anders geraden uit de naam (CV-ketel → vlam), anders de eerste letter. In takenrijen een klein gekleurd icoon voor de apparaatnaam. |
| Vorm | Afronding 6px, randen 1px, geen schaduw behalve bij panelen/menu's/toast. Spacing in stappen van 4px. |
| Typografie | **Inter** (lokaal via npm), cijfers in gelijke breedte (`tabular-nums`). |
| Iconen | **Heroicons** (outline 24 voor navigatie, mini 20 in rijen). |
| Dichtheid | Desktop compact (rijen ~40px, tekst 14px). Mobiel ruim (tikdoelen ≥ 48px). |
| Animatie | Rijk maar functioneel: panelen schuiven in, vinkje vult zich, afgevinkte rij glijdt weg, lijsten komen gestaffeld binnen. Uit bij `prefers-reduced-motion`. |
| Techniek | Gewone CSS met tokens (CSS-variabelen), per component een eigen bestand. |

## Schermen
| Scherm | Indeling |
|---|---|
| Navigatie | Twee plekken: **Taken** en **Apparaten**. Desktop: inklapbare iconenbalk, bovenin Toevoegen, onderin Instellingen. Mobiel: tabbalk Taken · + · Apparaten, tandwiel rechtsboven in de kop. |
| Taken (startscherm) | Schakelaar **Binnenkort \| Alles**. Binnenkort: geen tegels, status-chips, takenrijen per urgentie (te laat / deze week / deze maand), daaronder Onvolledig. Alles: ook later en zonder datum. |
| Taakrij | Leeg rondje vooraan = afvinken (met undo-toast). Tik op de rij = **taakoverzicht** (sheet): status, apparaat, volgende keer / hoe vaak / laatst gedaan, geschiedenis, en knoppen Afgerond · Uitstellen · Bewerken · Verwijderen. `⋯`-menu blijft als snelkoppeling. |
| Apparaten | Rijen gegroepeerd per ruimte, live zoeken bovenaan. Per rij: naam, merk/model, rechts eerstvolgende taak of "onvolledig". |
| Formulieren | Desktop: paneel dat van rechts inschuift. Mobiel: sheet van onderen. |
| Toevoegen ("+") | Eerst kiezen: **Apparaten toevoegen** (rondgang per ruimte) of **Taak toevoegen** (apparaat zoeken, dan het taakformulier). Na elk nieuw apparaat vraagt de app meteen "Welk onderhoud?" met voorstellen uit `utils/sjablonen.js`; op mobiel een bijna schermvullende sheet. |
| Nieuwe taak | Vraagt **Laatst gedaan** (Weet ik niet / Net gedaan / Datum) in plaats van "eerste keer"; de app rekent de volgende keer uit. |
| Instellingen | Tandwiel onderin de iconenbalk, op mobiel rechtsboven in de kop. Bevat thema (Systeem/Licht/Donker), ruimtes en categorieën. Hernoemen past apparaten mee aan (zelfde naam = samenvoegen); verwijderen verplaatst eerst de apparaten (bij categorie mag "geen categorie"). |
| "Binnenkort" | Blijft zichtbaar, ingetogen en uitgeschakeld met klein label. |

## Aanpak
1. Tokens + Overzicht (donker en licht, desktop en mobiel) → goedkeuring.
2. Daarna de overige schermen; de oude `index.css` verdwijnt als alles is omgebouwd.
