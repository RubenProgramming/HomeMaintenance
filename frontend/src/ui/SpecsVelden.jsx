import { useState } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'

// Het vrije "specs"-object van een apparaat bewerken, als lijst met rijen.
// De vertaling object <-> rijen staat in utils/specs.js.
//
// Bewaart zelf geen rijen: de ouder geeft "rijen" mee en krijgt via onChange
// de nieuwe lijst terug (een "controlled component").
// Bij opslaan gaat de hele lijst naar de backend, dus weghalen en hernoemen werken ook.
//
// onderwerpen: namen die al bij andere apparaten voorkomen (specOnderwerpen in utils/specs.js).
// - Die staan als knopjes klaar: één tik = rij met die naam, je typt alleen de waarde.
// - Het naamveld stelt ze ook voor tijdens het typen.
// - Een nieuwe naam typen mag altijd; die komt daarna vanzelf in de lijst.
const MAX_KNOPJES = 8

function SpecsVelden({ rijen, onChange, onderwerpen = [] }) {
  // De rij die net is toegevoegd: daar gaat de cursor naartoe
  const [nieuw, setNieuw] = useState(null)

  function wijzigRij(index, veld, waarde) {
    onChange(rijen.map((rij, i) => (i === index ? { ...rij, [veld]: waarde } : rij)))
  }

  function voegToe(sleutel = '') {
    setNieuw({ index: rijen.length, veld: sleutel ? 'waarde' : 'sleutel' })
    onChange([...rijen, { sleutel, waarde: '' }])
  }

  // Onderwerpen die dit apparaat nog niet heeft (hoofdletters tellen niet mee)
  const al = new Set(rijen.map((r) => r.sleutel.trim().toLowerCase()))
  const beschikbaar = onderwerpen.filter((naam) => !al.has(naam.toLowerCase()))

  return (
    <div className="specs">
      {rijen.map((rij, index) => (
        <div className="specs__rij" key={index}>
          <input
            className="invoer"
            list="spec-onderwerpen"
            placeholder="Naam, bijv. Filtertype"
            aria-label="Naam van de specificatie"
            value={rij.sleutel}
            autoFocus={nieuw?.index === index && nieuw.veld === 'sleutel'}
            onChange={(e) => wijzigRij(index, 'sleutel', e.target.value)}
          />
          <input
            className="invoer"
            placeholder="Waarde"
            aria-label={rij.sleutel ? `Waarde van ${rij.sleutel}` : 'Waarde'}
            value={rij.waarde}
            autoFocus={nieuw?.index === index && nieuw.veld === 'waarde'}
            onChange={(e) => wijzigRij(index, 'waarde', e.target.value)}
          />
          <button
            type="button"
            className="btn btn--stil btn--icoon"
            onClick={() => onChange(rijen.filter((_, i) => i !== index))}
            aria-label="Specificatie verwijderen"
            title="Verwijderen"
          >
            <XMarkIcon aria-hidden />
          </button>
        </div>
      ))}

      {/* Voorstellen tijdens het typen in het naamveld */}
      <datalist id="spec-onderwerpen">
        {beschikbaar.map((naam) => <option key={naam} value={naam} />)}
      </datalist>

      {beschikbaar.length > 0 && (
        <div className="specs__onderwerpen">
          <span className="veld__hint">Gebruikt bij je andere apparaten</span>
          <div className="keuzes">
            {beschikbaar.slice(0, MAX_KNOPJES).map((naam) => (
              <button key={naam} type="button" className="keuze keuze--plus" onClick={() => voegToe(naam)}>
                <PlusIcon aria-hidden />
                {naam}
              </button>
            ))}
          </div>
        </div>
      )}

      <button type="button" className="btn btn--stil specs__toevoegen" onClick={() => voegToe()}>
        <PlusIcon aria-hidden />
        {onderwerpen.length > 0 ? 'Nieuw onderwerp' : 'Specificatie toevoegen'}
      </button>
    </div>
  )
}

export default SpecsVelden
