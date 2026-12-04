// Gangbaar onderhoud per soort apparaat. Bij een nieuw apparaat stelt de app deze taken voor,
// zodat je niet zelf hoeft te bedenken (en in te typen) wat erbij hoort.
// Bewust een vaste lijst in de code: geen beheerscherm, je kunt een voorstel altijd negeren
// of aanpassen. Herkenning gaat op woorden in de naam ("CV-ketel Intergas" → cv-ketel).
//
// every + unit zoals in de backend: days | weeks | months | years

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

const SJABLONEN = [
  { woorden: ['cv', 'ketel', 'verwarming', 'combiketel'], taken: [
    { title: 'Jaarlijks onderhoud', ...JAAR() },
    { title: 'Waterdruk controleren en bijvullen', ...MAAND(3) },
    { title: 'Radiatoren ontluchten', ...JAAR() },
  ] },
  { woorden: ['warmtepomp'], taken: [
    { title: 'Onderhoudsbeurt', ...JAAR() },
    { title: 'Filters schoonmaken', ...MAAND(3) },
  ] },
  { woorden: ['airco', 'airconditioning'], taken: [
    { title: 'Filters schoonmaken', ...MAAND(3) },
    { title: 'Onderhoudsbeurt', ...JAAR() },
  ] },
  { woorden: ['ventilatie', 'wtw', 'mv-box', 'mechanische'], taken: [
    { title: 'Filters vervangen', ...MAAND(6) },
    { title: 'Ventielen schoonmaken', ...JAAR() },
  ] },
  { woorden: ['boiler', 'geiser', 'close-in', 'quooker'], taken: [
    { title: 'Ontkalken', ...JAAR() },
    { title: 'Filter vervangen', ...JAAR() },
  ] },
  { woorden: ['rookmelder', 'rookalarm'], taken: [
    { title: 'Testen', ...MAAND() },
    { title: 'Batterij vervangen', ...JAAR() },
  ] },
  { woorden: ['koolmonoxide', 'co-melder', 'co melder'], taken: [
    { title: 'Testen', ...MAAND() },
    { title: 'Batterij vervangen', ...JAAR() },
  ] },
  { woorden: ['brandblusser', 'blusser'], taken: [
    { title: 'Drukmeter controleren', ...MAAND(6) },
    { title: 'Laten keuren', ...JAAR(2) },
  ] },
  { woorden: ['blusdeken'], taken: [{ title: 'Controleren', ...JAAR() }] },
  { woorden: ['vaatwasser', 'vaatwasmachine'], taken: [
    { title: 'Filter schoonmaken', ...MAAND() },
    { title: 'Reinigingsprogramma draaien', ...MAAND(3) },
  ] },
  { woorden: ['wasmachine'], taken: [
    { title: 'Pluizenfilter schoonmaken', ...MAAND(3) },
    { title: 'Hete was met reiniger', ...MAAND() },
  ] },
  { woorden: ['droger', 'wasdroger'], taken: [
    { title: 'Condensor schoonmaken', ...MAAND() },
  ] },
  { woorden: ['koelkast', 'vriezer', 'koel-vries', 'diepvries'], taken: [
    { title: 'Ontdooien en schoonmaken', ...MAAND(6) },
    { title: 'Achterkant stofvrij maken', ...JAAR() },
  ] },
  { woorden: ['afzuigkap', 'wasemkap'], taken: [
    { title: 'Vetfilter schoonmaken', ...MAAND() },
    { title: 'Koolstoffilter vervangen', ...MAAND(6) },
  ] },
  { woorden: ['oven'], taken: [{ title: 'Schoonmaken', ...MAAND(3) }] },
  { woorden: ['espresso', 'koffie', 'koffiemachine', 'senseo', 'nespresso'], taken: [
    { title: 'Ontkalken', ...MAAND(2) },
    { title: 'Zetgroep schoonmaken', ...MAAND() },
  ] },
  { woorden: ['waterkoker'], taken: [{ title: 'Ontkalken', ...MAAND(2) }] },
  { woorden: ['waterontharder', 'ontharder'], taken: [{ title: 'Zout bijvullen', ...MAAND(2) }] },
  { woorden: ['waterfilter'], taken: [{ title: 'Filter vervangen', ...MAAND(6) }] },
  { woorden: ['dakgoot', 'goot', 'goten'], taken: [{ title: 'Schoonmaken', ...JAAR() }] },
  { woorden: ['dak'], taken: [{ title: 'Inspecteren', ...JAAR() }] },
  { woorden: ['schoorsteen', 'kachel', 'houtkachel', 'open haard', 'haard'], taken: [
    { title: 'Schoorsteen laten vegen', ...JAAR() },
  ] },
  { woorden: ['zonnepaneel', 'zonnepanelen', 'omvormer'], taken: [
    { title: 'Opbrengst controleren', ...MAAND(3) },
    { title: 'Panelen schoonmaken', ...JAAR() },
  ] },
  { woorden: ['kozijn', 'kozijnen', 'buitenschilderwerk'], taken: [
    { title: 'Controleren op houtrot', ...JAAR() },
    { title: 'Schilderen', ...JAAR(6) },
  ] },
  { woorden: ['kit', 'kitnaden', 'douche', 'badkamer'], taken: [{ title: 'Kitnaden controleren', ...JAAR() }] },
  { woorden: ['afvoer', 'riool', 'putje'], taken: [{ title: 'Afvoer reinigen', ...MAAND(3) }] },
  { woorden: ['grasmaaier', 'maaier', 'robotmaaier'], taken: [
    { title: 'Messen slijpen of vervangen', ...JAAR() },
    { title: 'Winterklaar maken', ...JAAR() },
  ] },
  { woorden: ['fiets', 'e-bike'], taken: [
    { title: 'Ketting smeren', ...MAAND() },
    { title: 'Onderhoudsbeurt', ...JAAR() },
  ] },
  { woorden: ['auto'], taken: [
    { title: 'Bandenspanning controleren', ...MAAND() },
    { title: 'APK', ...JAAR() },
  ] },
  { woorden: ['printer', '3d-printer'], taken: [{ title: 'Schoonmaken en smeren', ...MAAND(3) }] },
  { woorden: ['stofzuiger', 'robotstofzuiger'], taken: [{ title: 'Filter schoonmaken', ...MAAND() }] },
  { woorden: ['meterkast', 'groepenkast', 'aardlekschakelaar'], taken: [{ title: 'Aardlekschakelaar testen', ...MAAND(6) }] },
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
