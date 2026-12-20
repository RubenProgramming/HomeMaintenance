import { useState } from 'react'
import { formatDatum, vandaagInput, vanInputDatum, verschuif } from '../utils/datum'

// Datum die bijna altijd vandaag is (afronden, logregel, "geldt vanaf"): je ziet "Vandaag",
// en pas na "andere dag" het datumveld. Een datum die al afwijkt toont meteen het veld niet,
// maar de datum als tekst, ook met "andere dag".
// Props: label, waarde ("2026-01-13"), onChange(waarde), max (optioneel, bijv. vandaagInput())
function DatumVeld({ label, waarde, onChange, max }) {
  const [kiezen, setKiezen] = useState(false)
  const vandaag = vandaagInput()
  const tekst = waarde === vandaag ? 'Vandaag' : waarde === verschuif(vandaag, { dagen: -1 }) ? 'Gisteren' : formatDatum(vanInputDatum(waarde))

  return (
    <div className="veld">
      <span className="veld__label">{label}</span>
      {kiezen ? (
        <input className="invoer" type="date" value={waarde} max={max} onChange={(e) => onChange(e.target.value)} required autoFocus aria-label={label} />
      ) : (
        <span className="datum-veld">
          <span>{tekst}</span>
          <button type="button" className="link-knop" onClick={() => setKiezen(true)}>
            andere dag
          </button>
        </span>
      )}
    </div>
  )
}

export default DatumVeld
