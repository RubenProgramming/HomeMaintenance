// Het vrije "specs"-object van een apparaat.
//
// Dit is precies waarom MongoDB hier goed past: een CV-ketel heeft andere
// specs dan een rookmelder. In de database is specs gewoon een object:
//   { "voltage": "220-240", "hertz": 50 }
// In het formulier is een lijst met rijen makkelijker: [{ sleutel, waarde }, ...]
// specsNaarRijen en rijenNaarSpecs vertalen tussen die twee vormen.

export function specsNaarRijen(specs = {}) {
  return Object.entries(specs).map(([sleutel, waarde]) => ({
    sleutel,
    waarde: waarde === null ? '' : String(waarde),
  }))
}

// onderwerpen: optioneel de bestaande namen (zie specOnderwerpen). Typ je "filtertype" terwijl
// "Filtertype" al bij een ander apparaat staat, dan wordt het "Filtertype": zo blijven de
// namen over alle apparaten heen gelijk.
export function rijenNaarSpecs(rijen, onderwerpen = []) {
  const bekend = new Map(onderwerpen.map((naam) => [naam.toLowerCase(), naam]))
  const specs = {}
  for (const { sleutel, waarde } of rijen) {
    const getypt = sleutel.trim()
    if (!getypt) continue
    const naam = bekend.get(getypt.toLowerCase()) ?? getypt
    // "50" wordt het getal 50, zodat je later in Mongo op getallen kunt zoeken
    const isGetal = /^-?\d+(\.\d+)?$/.test(waarde.trim())
    specs[naam] = isGetal ? Number(waarde) : waarde
  }
  return specs
}

// De "lijst met specificatie-onderwerpen": alle namen die bij je apparaten voorkomen,
// meest gebruikte eerst. Hoofdletters tellen niet mee ("filtertype" = "Filtertype");
// van elke naam nemen we de schrijfwijze die het vaakst voorkomt.
// Er is geen aparte lijst in de database: een nieuw onderwerp staat erin zodra één apparaat het heeft.
export function specOnderwerpen(apparaten = []) {
  const perNaam = new Map() // "filtertype" -> { aantal, schrijfwijzen: Map("Filtertype" -> 3) }
  for (const apparaat of apparaten) {
    for (const naam of Object.keys(apparaat.specs ?? {})) {
      const sleutel = naam.trim().toLowerCase()
      if (!sleutel) continue
      const item = perNaam.get(sleutel) ?? { aantal: 0, schrijfwijzen: new Map() }
      item.aantal += 1
      item.schrijfwijzen.set(naam, (item.schrijfwijzen.get(naam) ?? 0) + 1)
      perNaam.set(sleutel, item)
    }
  }
  return [...perNaam.values()]
    .map(({ aantal, schrijfwijzen }) => ({
      naam: [...schrijfwijzen.entries()].sort((a, b) => b[1] - a[1])[0][0],
      aantal,
    }))
    .sort((a, b) => b.aantal - a.aantal || a.naam.localeCompare(b.naam, 'nl'))
    .map(({ naam }) => naam)
}
