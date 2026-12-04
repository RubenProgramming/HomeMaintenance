# UI-ontwerp — herontwerp vanaf de grond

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
| Apparaatpagina | Kop met grote gekleurde tegel, ruimte en categorie als labels met icoon, acties in ⋯. Daaronder een **statuskaart**: volgende onderhoud in urgentiekleur + kerncijfers (taken, laatst, kosten). Dan Onderhoud (met "laatst …" per taak), Logboek als tijdlijn (groen vinkje = afgevinkt, amber moersleutel = los onderhoud), Gegevens (alleen ingevulde). Sectiekoppen met getint icoon en aantal. |
| Formulieren | Desktop: paneel dat van rechts inschuift. Mobiel: sheet van onderen. |
| Toevoegen ("+") | Eerst kiezen: **Apparaten toevoegen** (rondgang per ruimte) of **Taak toevoegen** (apparaat zoeken, dan het taakformulier). Na elk nieuw apparaat vraagt de app meteen "Welk onderhoud?" met voorstellen uit `utils/sjablonen.js`; op mobiel een bijna schermvullende sheet. |
| Nieuwe taak | Vraagt **Laatst gedaan** (Weet ik niet / Net gedaan / Datum) in plaats van "eerste keer"; de app rekent de volgende keer uit. |
| Instellingen | Tandwiel onderin de iconenbalk, op mobiel rechtsboven in de kop. Bevat thema (Systeem/Licht/Donker), ruimtes en categorieën. Hernoemen past apparaten mee aan (zelfde naam = samenvoegen); verwijderen verplaatst eerst de apparaten (bij categorie mag "geen categorie"). |
| "Binnenkort" | Blijft zichtbaar, ingetogen en uitgeschakeld met klein label. |

## Aanpak
1. Tokens + Overzicht (donker en licht, desktop en mobiel) → goedkeuring.
2. Daarna de overige schermen; de oude `index.css` verdwijnt als alles is omgebouwd.
