// Gangbaar onderhoud per soort apparaat. Bij een nieuw apparaat stelt de app deze taken voor,
// zodat je niet zelf hoeft te bedenken (en in te typen) wat erbij hoort.
// Bewust een vaste lijst in de code: geen beheerscherm, je kunt een voorstel altijd negeren
// of aanpassen. Herkenning gaat op woorden in de naam ("CV-ketel Intergas" → cv-ketel).
//
// every + unit zoals in de backend: days | weeks | months | years
// notes: standaarduitleg, één stap per regel. Je kunt hem bij het toevoegen nog aanpassen.

// Snelkeuzes voor het interval in formulieren: de meeste onderhoudstaken zijn een van deze
export const SNELKEUZES = [
  { label: 'Elke maand', every: 1, unit: 'months' },
  { label: 'Elk kwartaal', every: 3, unit: 'months' },
  { label: 'Elk half jaar', every: 6, unit: 'months' },
  { label: 'Elk jaar', every: 1, unit: 'years' },
  { label: 'Elke 2 jaar', every: 2, unit: 'years' },
]

const JAAR = (every = 1) => ({ every, unit: 'years' })
const MAAND = (every = 1) => ({ every, unit: 'months' })
// Uitleg: elke regel is een stap (de app toont dat als stappenplan om af te vinken)
const stappen = (...regels) => ({ notes: regels.join('\n') })

const SJABLONEN = [
  { woorden: ['cv', 'ketel', 'verwarming', 'combiketel'], taken: [
    { title: 'Jaarlijks onderhoud', ...JAAR(), ...stappen(
      'Afspraak maken met de installateur (liefst voor het stookseizoen)',
      'Onderhoudsboekje of factuur bewaren',
      'Waterdruk na afloop controleren',
    ) },
    { title: 'Waterdruk controleren en bijvullen', ...MAAND(3), ...stappen(
      'Druk aflezen op de ketel: koud hoort die tussen 1,5 en 2 bar',
      'Te laag? Vulslang aansluiten op de vulkraan en langzaam bijvullen',
      'Kraan dicht, slang eraf en de druk nog eens controleren',
    ) },
    { title: 'Radiatoren ontluchten', ...JAAR(), ...stappen(
      'Verwarming uitzetten en een half uur laten afkoelen',
      'Per radiator het ontluchtingsnippeltje met een sleuteltje opendraaien, doek eronder',
      'Dichtdraaien zodra er water komt in plaats van lucht',
      'Waterdruk van de ketel controleren en zo nodig bijvullen',
    ) },
  ] },
  { woorden: ['warmtepomp'], taken: [
    { title: 'Onderhoudsbeurt', ...JAAR(), ...stappen('Afspraak maken met de installateur', 'Rapport of factuur bewaren') },
    { title: 'Filters schoonmaken', ...MAAND(3), ...stappen(
      'Warmtepomp uitzetten',
      'Filters eruit halen, uitkloppen of afspoelen en laten drogen',
      'Terugplaatsen en weer aanzetten',
    ) },
  ] },
  { woorden: ['airco', 'airconditioning'], taken: [
    { title: 'Filters schoonmaken', ...MAAND(3), ...stappen(
      'Airco uitzetten',
      'Klep van de binnenunit open en de filters eruit halen',
      'Stofzuigen of afspoelen met lauw water, goed laten drogen',
      'Terugplaatsen',
    ) },
    { title: 'Onderhoudsbeurt', ...JAAR(), ...stappen('Afspraak maken met de installateur', 'Rapport of factuur bewaren') },
  ] },
  { woorden: ['ventilatie', 'wtw', 'mv-box', 'mechanische'], taken: [
    { title: 'Filters vervangen', ...MAAND(6), ...stappen(
      'Ventilatie uitzetten of de stekker eruit',
      'Oude filters eruit; let op de pijl voor de luchtrichting',
      'Nieuwe filters plaatsen (type staat op de unit of in de handleiding)',
      'Weer aanzetten; zo nodig de filtermelding resetten',
    ) },
    { title: 'Ventielen schoonmaken', ...JAAR(), ...stappen(
      'Ventielen uit plafond of muur draaien; onthoud de stand',
      'Afwassen met warm sop en laten drogen',
      'Terugplaatsen in dezelfde stand',
    ) },
  ] },
  { woorden: ['boiler', 'geiser', 'close-in', 'quooker'], taken: [
    { title: 'Ontkalken', ...JAAR(), ...stappen(
      'Stroom eraf en het apparaat laten afkoelen',
      'Ontkalken volgens de handleiding',
      'Goed doorspoelen voordat je het weer gebruikt',
    ) },
    { title: 'Filter vervangen', ...JAAR(), ...stappen('Juiste filter bestellen (type in de handleiding)', 'Oude filter eruit, nieuwe erin', 'Even laten doorstromen') },
  ] },
  { woorden: ['rookmelder', 'rookalarm'], taken: [
    { title: 'Testen', ...MAAND(), ...stappen(
      'Testknop een paar seconden ingedrukt houden tot het alarm afgaat',
      'Geen geluid? Batterij vervangen en opnieuw testen',
    ) },
    { title: 'Batterij vervangen', ...JAAR(), ...stappen(
      'Batterijtype aflezen (staat op de melder of de oude batterij)',
      'Melder van de voet draaien en de nieuwe batterij plaatsen',
      'Terugdraaien en de testknop indrukken',
      'Houdbaarheidsdatum bekijken: na ongeveer 10 jaar de hele melder vervangen',
    ) },
  ] },
  { woorden: ['koolmonoxide', 'co-melder', 'co melder'], taken: [
    { title: 'Testen', ...MAAND(), ...stappen('Testknop indrukken tot het alarm afgaat', 'Geen geluid? Batterij vervangen en opnieuw testen') },
    { title: 'Batterij vervangen', ...JAAR(), ...stappen(
      'Nieuwe batterij plaatsen (type staat op de melder)',
      'Testknop indrukken',
      'Vervangdatum op de melder bekijken',
    ) },
  ] },
  { woorden: ['brandblusser', 'blusser'], taken: [
    { title: 'Drukmeter controleren', ...MAAND(6), ...stappen('Wijzer moet in het groene vak staan', 'Zegel en slang controleren op schade') },
    { title: 'Laten keuren', ...JAAR(2), ...stappen('Keuring aanvragen bij een erkend bedrijf', 'Keurlabel controleren') },
  ] },
  { woorden: ['blusdeken'], taken: [{ title: 'Controleren', ...JAAR(), ...stappen('Hangt hij goed bereikbaar?', 'Lusjes en verpakking heel?') }] },
  { woorden: ['vaatwasser', 'vaatwasmachine'], taken: [
    { title: 'Filter schoonmaken', ...MAAND(), ...stappen(
      'Onderste korf eruit halen',
      'Filter in de bodem losdraaien en uitnemen',
      'Afspoelen onder de kraan en met een borsteltje schoonmaken',
      'Terugdraaien tot hij vastklikt',
    ) },
    { title: 'Reinigingsprogramma draaien', ...MAAND(3), ...stappen('Lege machine met machinereiniger', 'Heetste programma draaien') },
  ] },
  { woorden: ['wasmachine'], taken: [
    { title: 'Pluizenfilter schoonmaken', ...MAAND(3), ...stappen(
      'Handdoek en bakje onder het klepje rechtsonder',
      'Eerst het slangetje leeg laten lopen (als dat er is)',
      'Filter losdraaien, schoonmaken en weer vastdraaien',
    ) },
    { title: 'Hete was met reiniger', ...MAAND(), ...stappen('Lege trommel met wasmachinereiniger', 'Programma op 90 graden draaien', 'Rubber van de deur afnemen') },
  ] },
  { woorden: ['droger', 'wasdroger'], taken: [
    { title: 'Condensor schoonmaken', ...MAAND(), ...stappen(
      'Klepje onderaan openen en de condensor eruit halen',
      'Uitspoelen met de douche tot er geen pluizen meer in zitten',
      'Laten uitlekken en terugplaatsen',
    ) },
  ] },
  { woorden: ['koelkast', 'vriezer', 'koel-vries', 'diepvries'], taken: [
    { title: 'Ontdooien en schoonmaken', ...MAAND(6), ...stappen(
      'Inhoud in koeltassen, apparaat uitzetten en deur open',
      'Handdoeken neerleggen en het ijs laten smelten',
      'Schoonmaken met lauw water en wat azijn, goed drogen',
      'Weer aanzetten en pas vullen als hij koud is',
    ) },
    { title: 'Achterkant stofvrij maken', ...JAAR(), ...stappen('Apparaat naar voren schuiven', 'Rooster en ventilatieruimte stofzuigen') },
  ] },
  { woorden: ['afzuigkap', 'wasemkap'], taken: [
    { title: 'Vetfilter schoonmaken', ...MAAND(), ...stappen(
      'Vetfilters uitklikken',
      'In de vaatwasser of in heet sop met afwasmiddel',
      'Goed laten drogen en terugplaatsen',
    ) },
    { title: 'Koolstoffilter vervangen', ...MAAND(6), ...stappen('Juiste filter bestellen (type in de handleiding)', 'Vetfilters eruit, koolstoffilter vervangen', 'Vetfilters terugplaatsen') },
  ] },
  { woorden: ['oven'], taken: [{ title: 'Schoonmaken', ...MAAND(3), ...stappen('Roosters en platen eruit', 'Binnenkant schoonmaken of het reinigingsprogramma gebruiken', 'Deurrubber afnemen') }] },
  { woorden: ['espresso', 'koffie', 'koffiemachine', 'senseo', 'nespresso'], taken: [
    { title: 'Ontkalken', ...MAAND(2), ...stappen(
      'Waterreservoir vullen met water en ontkalker (verhouding op de verpakking)',
      'Ontkalkprogramma starten, of stoompijp en uitloop om en om laten lopen',
      'Twee keer naspoelen met schoon water',
    ) },
    { title: 'Zetgroep schoonmaken', ...MAAND(), ...stappen('Zetgroep uitnemen (als dat kan)', 'Afspoelen met lauw water, geen afwasmiddel', 'Laten drogen en terugplaatsen') },
  ] },
  { woorden: ['waterkoker'], taken: [{ title: 'Ontkalken', ...MAAND(2), ...stappen('Half vullen met water en een scheut azijn', 'Koken en een uur laten staan', 'Twee keer koken met schoon water') }] },
  { woorden: ['waterontharder', 'ontharder'], taken: [{ title: 'Zout bijvullen', ...MAAND(2), ...stappen('Zoutniveau in het reservoir bekijken', 'Bijvullen met regeneratiezout (tabletten)') }] },
  { woorden: ['waterfilter'], taken: [{ title: 'Filter vervangen', ...MAAND(6), ...stappen('Nieuw filter klaarleggen', 'Water dicht, oud filter eruit, nieuw erin', 'Water open en even laten doorlopen') }] },
  { woorden: ['dakgoot', 'goot', 'goten'], taken: [{ title: 'Schoonmaken', ...JAAR(), ...stappen('Na de bladval, met een stevige ladder en iemand erbij', 'Bladeren en vuil eruit scheppen', 'Doorspoelen met water en de afvoer controleren') }] },
  { woorden: ['dak'], taken: [{ title: 'Inspecteren', ...JAAR(), ...stappen('Vanaf de grond of met een verrekijker: dakpannen, nok en lood', 'Op zolder kijken naar vochtplekken') }] },
  { woorden: ['schoorsteen', 'kachel', 'houtkachel', 'open haard', 'haard'], taken: [
    { title: 'Schoorsteen laten vegen', ...JAAR(), ...stappen('Afspraak maken met een erkend schoorsteenveger (voor het stookseizoen)', 'Veegbewijs bewaren voor de verzekering') },
  ] },
  { woorden: ['zonnepaneel', 'zonnepanelen', 'omvormer'], taken: [
    { title: 'Opbrengst controleren', ...MAAND(3), ...stappen('Opbrengst in de app of op de omvormer bekijken', 'Vergelijken met dezelfde periode vorig jaar', 'Foutmeldingen op de omvormer?') },
    { title: 'Panelen schoonmaken', ...JAAR(), ...stappen('Alleen als ze echt vuil zijn: met zacht water en een zachte borstel', 'Geen hogedrukreiniger of zeep') },
  ] },
  { woorden: ['kozijn', 'kozijnen', 'buitenschilderwerk'], taken: [
    { title: 'Controleren op houtrot', ...JAAR(), ...stappen('Hoeken en onderdorpels nalopen', 'Met een schroevendraaier prikken: zacht hout = rot', 'Barsten in verf of kit noteren') },
    { title: 'Schilderen', ...JAAR(6), ...stappen('Offerte vragen of zelf plannen voor droog weer', 'Schuren, plamuren, gronden en aflakken') },
  ] },
  { woorden: ['kit', 'kitnaden', 'douche', 'badkamer'], taken: [{ title: 'Kitnaden controleren', ...JAAR(), ...stappen('Kitnaden nalopen op scheuren, loslaten en schimmel', 'Slechte stukken eruit snijden en opnieuw kitten') }] },
  { woorden: ['afvoer', 'riool', 'putje'], taken: [{ title: 'Afvoer reinigen', ...MAAND(3), ...stappen('Haren en vuil uit het putje halen', 'Heet water met soda doorspoelen') }] },
  { woorden: ['grasmaaier', 'maaier', 'robotmaaier'], taken: [
    { title: 'Messen slijpen of vervangen', ...JAAR(), ...stappen('Stroom of bougiekabel eraf', 'Messen losdraaien, slijpen of vervangen', 'Maaidek schoonmaken') },
    { title: 'Winterklaar maken', ...JAAR(), ...stappen('Schoonmaken en drogen', 'Accu binnen bewaren en half opladen', 'Droog en vorstvrij opbergen') },
  ] },
  { woorden: ['fiets', 'e-bike'], taken: [
    { title: 'Ketting smeren', ...MAAND(), ...stappen('Ketting schoonmaken met een doek', 'Kettingolie op elke schakel, overtollige olie afvegen') },
    { title: 'Onderhoudsbeurt', ...JAAR(), ...stappen('Afspraak maken bij de fietsenmaker') },
  ] },
  { woorden: ['auto'], taken: [
    { title: 'Bandenspanning controleren', ...MAAND(), ...stappen('Bij koude banden meten', 'Juiste spanning staat in de deurstijl of het tankklepje') },
    { title: 'APK', ...JAAR(), ...stappen('APK-datum controleren', 'Afspraak maken bij de garage') },
  ] },
  { woorden: ['printer', '3d-printer'], taken: [{ title: 'Schoonmaken en smeren', ...MAAND(3), ...stappen('Printbed en nozzle schoonmaken', 'Assen en spindels licht smeren', 'Riemspanning controleren') }] },
  { woorden: ['stofzuiger', 'robotstofzuiger'], taken: [{ title: 'Filter schoonmaken', ...MAAND(), ...stappen('Opvangbak legen', 'Filter uitkloppen of afspoelen (als dat mag) en laten drogen', 'Haren van de borstel knippen') }] },
  { woorden: ['meterkast', 'groepenkast', 'aardlekschakelaar'], taken: [{ title: 'Aardlekschakelaar testen', ...MAAND(6), ...stappen('Op de testknop van elke aardlekschakelaar drukken: hij moet uitschakelen', 'Weer inschakelen', 'Klokken en apparaten met een display opnieuw instellen') }] },
]

// Voorstellen voor een apparaatnaam; leeg als we hem niet herkennen
export function voorstellenVoor(naam) {
  const tekst = ` ${naam.toLowerCase().replace(/[^a-z0-9à-ÿ-]+/g, ' ')} `
  const gevonden = []
  for (const sjabloon of SJABLONEN) {
    if (sjabloon.woorden.some((woord) => tekst.includes(` ${woord} `) || tekst.includes(` ${woord}`))) {
      for (const taak of sjabloon.taken) {
        if (!gevonden.some((t) => t.title === taak.title)) gevonden.push(taak)
      }
    }
  }
  return gevonden.slice(0, 4)
}
