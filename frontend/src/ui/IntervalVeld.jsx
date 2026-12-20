import { useState } from 'react'
import { SNELKEUZES } from '../utils/sjablonen'

const ANDERS = 'anders'

// "Hoe vaak?": een dropdown met de gangbare keuzes, en pas bij "Anders…" het getal + de eenheid.
// Een waarde die niet bij een keuze past (bijv. elke 10 weken) staat meteen op "Anders".
// Props: every, unit, onChange(every, unit), label (optioneel)
function IntervalVeld({ every, unit, onChange, label = 'Hoe vaak?' }) {
  const isSnel = (s) => Number(every) === s.every && unit === s.unit
  const [anders, setAnders] = useState(() => !SNELKEUZES.some(isSnel))
  const gekozen = anders ? undefined : SNELKEUZES.find(isSnel)
  const toonAnders = !gekozen

  function kies(waarde) {
    if (waarde === ANDERS) return setAnders(true)
    const s = SNELKEUZES.find((x) => x.label === waarde)
    setAnders(false)
    onChange(s.every, s.unit)
  }

  return (
    <div className="veld">
      {label && <span className="veld__label">{label}</span>}
      <select className="invoer" value={gekozen?.label ?? ANDERS} onChange={(e) => kies(e.target.value)} aria-label={label || 'Hoe vaak'}>
        {SNELKEUZES.map((s) => <option key={s.label} value={s.label}>{s.label}</option>)}
        <option value={ANDERS}>Anders…</option>
      </select>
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
