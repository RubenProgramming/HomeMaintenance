// Ruimtes: de lijst staat in de backend (GET /rooms) en beheer je via Instellingen.
// Een apparaat verwijst naar zijn ruimtes met de naam (asset.locations). Een apparaat kan
// in meerdere ruimtes staan (rookmelders, radiatoren); de eerste is de hoofdruimte.

// Alle ruimtes van een apparaat (ook bij een apparaat van vóór meerdere ruimtes: alleen location)
export function ruimtesVan(apparaat) {
  if (apparaat?.locations?.length) return apparaat.locations
  return apparaat?.location ? [apparaat.location] : []
}

// Als tekst. kort: hooguit twee namen, daarna "+ 3" (voor rijen waar weinig plek is)
export function ruimteTekst(apparaat, { kort = false } = {}) {
  const namen = ruimtesVan(apparaat)
  if (kort && namen.length > 2) return `${namen[0]} + ${namen.length - 1}`
  return namen.join(', ')
}

// Staat dit apparaat (ook) in deze ruimte?
export function staatIn(apparaat, ruimte) {
  return ruimtesVan(apparaat).some((r) => zelfdeRuimte(r, ruimte))
}

// Namen in de volgorde van de lijst, plus eventuele ruimtes die apparaten gebruiken
// maar (nog) niet in de lijst staan, zodat er nooit een apparaat "zoekraakt".
export function ruimteNamen(ruimtes = [], apparaten = []) {
  const namen = ruimtes.map((r) => r.name)
  for (const a of apparaten) {
    for (const r of ruimtesVan(a)) {
      if (!namen.some((n) => zelfdeRuimte(n, r))) namen.push(r)
    }
  }
  return namen
}

// Hoofdletterongevoelig, net als in de backend: "keuken" en "Keuken" zijn dezelfde ruimte
export function zelfdeRuimte(a, b) {
  return a?.trim().toLowerCase() === b?.trim().toLowerCase()
}
