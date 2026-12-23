// Wie er in huis zijn, en van wie iets is.

export const naamVan = (lid) => lid?.name || lid?.email || 'je huisgenoot'

// "Anna", "Anna en Bram", "Anna, Bram en Carla"
export function opsomming(namen) {
  return namen.length < 2 ? (namen[0] ?? '') : `${namen.slice(0, -1).join(', ')} en ${namen.at(-1)}`
}

// Van wie een contract, rekening of inkomen is, en of het gedeeld is.
// - samen: er wonen er meer in huis (anders valt er niets te delen)
// - vanMij: van jezelf. Weggooien en delen kan alleen de eigenaar.
// - label: voor in een lijst ("Gedeeld", "Van Anna"), of null
export function vanWie(ding, huishouden) {
  const leden = huishouden?.members ?? []
  const ik = leden.find((lid) => lid.me)
  const vanMij = !ik || !ding.ownerId || ding.ownerId === ik._id
  const samen = leden.length > 1
  const anderen = opsomming(leden.filter((lid) => !lid.me).map(naamVan))
  const eigenaar = vanMij ? null : naamVan(leden.find((lid) => lid._id === ding.ownerId))
  return {
    samen,
    vanMij,
    anderen,
    label: eigenaar ? `Van ${eigenaar}` : samen && ding.shared ? 'Gedeeld' : null,
    tekst: eigenaar ? `Van ${eigenaar}, met jou gedeeld` : samen ? (ding.shared ? `Met ${anderen}` : 'Nee, alleen jij ziet dit') : null,
  }
}
