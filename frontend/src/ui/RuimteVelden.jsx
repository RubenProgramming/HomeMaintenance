import { useState } from 'react'
import { CheckIcon, PlusIcon } from '@heroicons/react/20/solid'
import { zelfdeRuimte } from '../utils/ruimtes'

// Ruimtes van een apparaat kiezen. Meerdere mag: een rookmelder hangt in de hal én op zolder.
// - ruimtes: namen uit de lijst van Instellingen, als knopjes om aan/uit te zetten
// - gekozen: de gekozen namen, in de volgorde van kiezen (de eerste is de hoofdruimte)
// - onChange(nieuweLijst)
// Een ruimte die nog niet in de lijst staat kun je intypen; die komt daarna vanzelf in de lijst.
function RuimteVelden({ ruimtes, gekozen, onChange }) {
  const [nieuw, setNieuw] = useState('')

  const isGekozen = (naam) => gekozen.some((g) => zelfdeRuimte(g, naam))
  // Gekozen namen die (nog) niet in de lijst staan ook als knopje tonen
  const alle = [...ruimtes, ...gekozen.filter((g) => !ruimtes.some((r) => zelfdeRuimte(r, g)))]

  function wissel(naam) {
    onChange(isGekozen(naam) ? gekozen.filter((g) => !zelfdeRuimte(g, naam)) : [...gekozen, naam])
  }

  function voegToe() {
    const naam = nieuw.trim()
    if (!naam) return
    // Bestaat al (andere hoofdletters)? Dan die schrijfwijze gebruiken
    const bestaand = alle.find((r) => zelfdeRuimte(r, naam)) ?? naam
    if (!isGekozen(bestaand)) onChange([...gekozen, bestaand])
    setNieuw('')
  }

  return (
    <div className="ruimte-velden">
      <div className="keuzes" role="group" aria-label="Ruimtes">
        {alle.map((naam) => {
          const aan = isGekozen(naam)
          return (
            <button key={naam} type="button" className="keuze keuze--vink" aria-pressed={aan} onClick={() => wissel(naam)}>
              {aan && <CheckIcon aria-hidden />}
              {naam}
            </button>
          )
        })}
      </div>
      <div className="ruimte-velden__nieuw">
        <input
          className="invoer"
          value={nieuw}
          onChange={(e) => setNieuw(e.target.value)}
          onKeyDown={(e) => {
            // Enter voegt de ruimte toe in plaats van het hele formulier op te slaan
            if (e.key === 'Enter') {
              e.preventDefault()
              voegToe()
            }
          }}
          placeholder="Andere ruimte"
          aria-label="Andere ruimte"
        />
        <button type="button" className="btn" onClick={voegToe} disabled={!nieuw.trim()}>
          <PlusIcon aria-hidden />
          Toevoegen
        </button>
      </div>
    </div>
  )
}

export default RuimteVelden
