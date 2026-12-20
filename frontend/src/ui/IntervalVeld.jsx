import { useState } from 'react'
import { SNELKEUZES } from '../utils/sjablonen'

// "Hoe vaak?": de snelkeuzes, en pas na "Anders…" het getal + de eenheid.
// Een waarde die niet bij een snelkeuze past (bijv. elke 10 weken) opent meteen "Anders".
// Props: every, unit, onChange(every, unit), label (optioneel)
function IntervalVeld({ every, unit, onChange, label = 'Hoe vaak?' }) {
  const isSnel = (s) => Number(every) === s.every && unit === s.unit
  const [anders, setAnders] = useState(() => !SNELKEUZES.some(isSnel))
  const toonAnders = anders || !SNELKEUZES.some(isSnel)

  return (
    <div className="veld">
      {label && <span className="veld__label">{label}</span>}
      <div className="keuzes" role="group" aria-label={label || 'Hoe vaak'}>
        {SNELKEUZES.map((s) => (
          <button
            key={s.label}
            type="button"
            className="keuze"
            aria-pressed={!toonAnders && isSnel(s)}
            onClick={() => {
              setAnders(false)
              onChange(s.every, s.unit)
            }}
          >
            {s.label}
          </button>
        ))}
        <button type="button" className="keuze" aria-pressed={toonAnders} onClick={() => setAnders(true)}>
          Anders…
        </button>
      </div>
      {toonAnders && (
        <div className="interval">
          <input
            className="invoer cijfers"
            type="number"
            min="1"
            value={every}
            onChange={(e) => onChange(e.target.value, unit)}
            required
            aria-label="Aantal"
          />
          <select className="invoer" value={unit} onChange={(e) => onChange(every, e.target.value)} aria-label="Eenheid">
            <option value="days">dagen</option>
            <option value="weeks">weken</option>
            <option value="months">maanden</option>
            <option value="years">jaar</option>
          </select>
        </div>
      )}
    </div>
  )
}

export default IntervalVeld
