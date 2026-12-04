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
// kleur: herkenbaar per soort, leesbaar in donker en licht (de tegel gebruikt hem getint)
export const CATEGORIE_ICONEN = {
  fire: { icoon: FireIcon, label: 'Verwarming', kleur: '#f97316' },
  bolt: { icoon: BoltIcon, label: 'Elektra', kleur: '#eab308' },
  'light-bulb': { icoon: LightBulbIcon, label: 'Verlichting', kleur: '#f59e0b' },
  beaker: { icoon: BeakerIcon, label: 'Water', kleur: '#3b82f6' },
  'shield-check': { icoon: ShieldCheckIcon, label: 'Veiligheid', kleur: '#ef4444' },
  wrench: { icoon: WrenchScrewdriverIcon, label: 'Gereedschap', kleur: '#8b5cf6' },
  cog: { icoon: CogIcon, label: 'Machine', kleur: '#64748b' },
  cube: { icoon: CubeIcon, label: 'Apparaat', kleur: '#14b8a6' },
  tv: { icoon: TvIcon, label: 'Beeld en geluid', kleur: '#ec4899' },
  computer: { icoon: ComputerDesktopIcon, label: 'Computer', kleur: '#6366f1' },
  wifi: { icoon: WifiIcon, label: 'Netwerk', kleur: '#06b6d4' },
  printer: { icoon: PrinterIcon, label: 'Printer', kleur: '#64748b' },
  home: { icoon: HomeModernIcon, label: 'Woning', kleur: '#0ea5e9' },
  sun: { icoon: SunIcon, label: 'Tuin en buiten', kleur: '#22c55e' },
  sparkles: { icoon: SparklesIcon, label: 'Schoonmaak', kleur: '#d946ef' },
  scissors: { icoon: ScissorsIcon, label: 'Hobby', kleur: '#f43f5e' },
  key: { icoon: KeyIcon, label: 'Sloten', kleur: '#d97706' },
  truck: { icoon: TruckIcon, label: 'Vervoer', kleur: '#78716c' },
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
