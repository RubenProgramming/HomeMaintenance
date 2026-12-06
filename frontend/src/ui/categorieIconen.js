import {
  BeakerIcon,
  BoltIcon,
  CogIcon,
  ComputerDesktopIcon,
  CubeIcon,
  FireIcon,
  HomeModernIcon,
  KeyIcon,
  LightBulbIcon,
  PrinterIcon,
  ScissorsIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SunIcon,
  TruckIcon,
  TvIcon,
  WifiIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline'

// Iconen die je in Instellingen aan een categorie kunt geven.
// In de database staat alleen de sleutel ("fire"); hier staat welk icoon dat is.
// Volgorde = volgorde in de kiezer.
// kleur: herkenbaar per soort, aardetinten die bij het warme thema passen (de tegel gebruikt hem getint)
export const CATEGORIE_ICONEN = {
  fire: { icoon: FireIcon, label: 'Verwarming', kleur: '#c4572f' },
  bolt: { icoon: BoltIcon, label: 'Elektra', kleur: '#b07f12' },
  'light-bulb': { icoon: LightBulbIcon, label: 'Verlichting', kleur: '#c0922a' },
  beaker: { icoon: BeakerIcon, label: 'Water', kleur: '#4f7d95' },
  'shield-check': { icoon: ShieldCheckIcon, label: 'Veiligheid', kleur: '#a8423a' },
  wrench: { icoon: WrenchScrewdriverIcon, label: 'Gereedschap', kleur: '#7d5f8f' },
  cog: { icoon: CogIcon, label: 'Machine', kleur: '#776e62' },
  cube: { icoon: CubeIcon, label: 'Apparaat', kleur: '#4d8577' },
  tv: { icoon: TvIcon, label: 'Beeld en geluid', kleur: '#a65471' },
  computer: { icoon: ComputerDesktopIcon, label: 'Computer', kleur: '#5b6a9a' },
  wifi: { icoon: WifiIcon, label: 'Netwerk', kleur: '#3f8a8f' },
  printer: { icoon: PrinterIcon, label: 'Printer', kleur: '#776e62' },
  home: { icoon: HomeModernIcon, label: 'Woning', kleur: '#8a6a4f' },
  sun: { icoon: SunIcon, label: 'Tuin en buiten', kleur: '#6b8a35' },
  sparkles: { icoon: SparklesIcon, label: 'Schoonmaak', kleur: '#9a5c8c' },
  scissors: { icoon: ScissorsIcon, label: 'Hobby', kleur: '#b3555f' },
  key: { icoon: KeyIcon, label: 'Sloten', kleur: '#a8742a' },
  truck: { icoon: TruckIcon, label: 'Vervoer', kleur: '#7a6e64' },
}

// Geen icoon gekozen voor de categorie? Dan raden we er een op basis van de naam,
// zodat ook zonder instellen elk apparaat een herkenbare, gekleurde tegel heeft.
const RAAD = [
  ['fire', ['cv', 'ketel', 'verwarming', 'kachel', 'haard', 'boiler', 'geiser', 'radiator']],
  ['shield-check', ['rookmelder', 'rookalarm', 'co-melder', 'koolmonoxide', 'brandblusser', 'blusdeken', 'alarm', 'veiligheid']],
  ['beaker', ['koffie', 'espresso', 'waterkoker', 'ontharder', 'waterfilter', 'quooker', 'kraan', 'afvoer', 'water']],
  ['cube', ['vaatwasser', 'wasmachine', 'droger', 'koelkast', 'vriezer', 'oven', 'magnetron', 'afzuigkap', 'wasemkap', 'keuken']],
  ['bolt', ['meterkast', 'groepenkast', 'zonnepaneel', 'zonnepanelen', 'omvormer', 'laadpaal', 'elektra', 'installatie']],
  ['cog', ['warmtepomp', 'airco', 'ventilatie', 'wtw', 'pomp', 'machine']],
  ['light-bulb', ['lamp', 'verlichting']],
  ['tv', ['tv', 'televisie', 'speaker', 'audio', 'versterker']],
  ['wifi', ['router', 'modem', 'wifi', 'nas', 'netwerk']],
  ['computer', ['computer', 'laptop', 'pc']],
  ['printer', ['printer']],
  ['sun', ['grasmaaier', 'maaier', 'tuin', 'vijver', 'zwembad', 'heg']],
  ['home', ['dak', 'goot', 'kozijn', 'gevel', 'schoorsteen', 'woning', 'huis']],
  ['truck', ['fiets', 'e-bike', 'auto', 'scooter', 'vervoer']],
  ['sparkles', ['stofzuiger', 'schoonmaak']],
  ['key', ['slot', 'deur', 'poort']],
  ['wrench', ['gereedschap', 'boor', 'zaag']],
]

export function raadIcoon(...namen) {
  for (const naam of namen) {
    if (!naam) continue
    const tekst = ` ${naam.toLowerCase().replace(/[^a-z0-9-]+/g, ' ')} `
    for (const [sleutel, woorden] of RAAD) {
      if (woorden.some((w) => tekst.includes(` ${w}`))) return sleutel
    }
  }
  return null
}

// Icoon-sleutel per categorienaam (hoofdletterongevoelig), uit de lijst van GET /categories
export function iconenPerCategorie(categorieen = []) {
  return Object.fromEntries(categorieen.map((c) => [c.name.toLowerCase(), c.icon]))
}
