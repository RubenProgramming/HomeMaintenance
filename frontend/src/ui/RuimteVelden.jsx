import { useState } from 'react'
import { XMarkIcon } from '@heroicons/react/20/solid'
import { zelfdeRuimte } from '../utils/ruimtes'

const NIEUW = '__nieuw'

// Ruimtes van een apparaat kiezen. Meerdere mag: een rookmelder hangt in de hal én op zolder.
// Rustig in plaats van een rij knopjes: de gekozen ruimtes als regels met een kruisje,
// en een dropdown om er een toe te voegen.
// - ruimtes: namen uit de lijst van Instellingen
// - gekozen: de gekozen namen, in de volgorde van kiezen (de eerste is de hoofdruimte)
// - onChange(nieuweLijst)
// Een ruimte die nog niet in de lijst staat kies je via "+ Nieuwe ruimte…"; die komt daarna vanzelf in de lijst.
function RuimteVelden({ ruimtes, gekozen, onChange }) {
  const [typen, setTypen] = useState(false)
  const [nieuw, setNieuw] = useState('')

  const isGekozen = (naam) => gekozen.some((g) => zelfdeRuimte(g, naam))
  const over = ruimtes.filter((r) => !isGekozen(r))

  function voegToe(naam) {
    const n = naam.trim()
    if (!n) return
    // Bestaat al (andere hoofdletters)? Dan die schrijfwijze gebruiken
    const bestaand = ruimtes.find((r) => zelfdeRuimte(r, n)) ?? n
    if (!isGekozen(bestaand)) onChange([...gekozen, bestaand])
  }

  function klaarMetTypen() {
    voegToe(nieuw)
    setNieuw('')
    setTypen(false)
  }

  return (
    <div className="ruimte-velden">
      {gekozen.length > 0 && (
        <ul className="ruimte-velden__lijst">
          {gekozen.map((naam, i) => (
            <li key={naam}>
              <span>
                {naam}
                {i === 0 && gekozen.length > 1 && <small className="zwak-tekst"> · hoofdruimte</small>}
              </span>
              <button
                type="button"
                className="btn btn--stil btn--icoon"
                onClick={() => onChange(gekozen.filter((g) => g !== naam))}
                aria-label={`${naam} weghalen`}
              >
                <XMarkIcon aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {typen ? (
        <input
          className="invoer"
          value={nieuw}
          onChange={(e) => setNieuw(e.target.value)}
          onKeyDown={(e) => {
            // Enter voegt de ruimte toe in plaats van het hele formulier op te slaan
            if (e.key === 'Enter') {
              e.preventDefault()
              klaarMetTypen()
            }
          }}
          onBlur={klaarMetTypen}
          placeholder="Naam van de nieuwe ruimte"
          aria-label="Nieuwe ruimte"
          maxLength={60}
          autoFocus
        />
      ) : (
        <select
          className="invoer"
          value=""
          aria-label={gekozen.length ? 'Nog een ruimte toevoegen' : 'Kies een ruimte'}
          onChange={(e) => (e.target.value === NIEUW ? setTypen(true) : voegToe(e.target.value))}
        >
          <option value="" disabled>{gekozen.length ? '+ Nog een ruimte…' : 'Kies een ruimte'}</option>
          {over.map((r) => <option key={r} value={r}>{r}</option>)}
          <option value={NIEUW}>+ Nieuwe ruimte…</option>
        </select>
      )}
    </div>
  )
}

export default RuimteVelden
