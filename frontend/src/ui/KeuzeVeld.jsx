import { useState } from 'react'

const NIEUW = '__nieuw'

// Eén waarde kiezen uit een lijst (bijv. categorie), als dropdown.
// "+ Nieuwe …" opent een veld om een eigen naam te typen; die komt na opslaan vanzelf
// in de lijst (zie backend/kern/labels.py).
// Props: label, opties (namen), waarde ('' = niets), onChange(naam), leeg (tekst voor "niets"), maxLength
function KeuzeVeld({ label, opties, waarde, onChange, leeg = 'Geen', maxLength = 60 }) {
  const zelfde = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const inLijst = opties.find((o) => waarde && zelfde(o, waarde))
  // Typen: na "+ Nieuw", of als de waarde (nog) niet in de lijst staat
  const [typen, setTypen] = useState(() => Boolean(waarde) && !inLijst)

  return (
    <div className="veld">
      <span className="veld__label">{label}</span>
      <select
        className="invoer"
        value={typen ? NIEUW : (inLijst ?? '')}
        aria-label={label}
        onChange={(e) => {
          const v = e.target.value
          setTypen(v === NIEUW)
          onChange(v === NIEUW ? '' : v)
        }}
      >
        <option value="">{leeg}</option>
        {opties.map((naam) => <option key={naam} value={naam}>{naam}</option>)}
        <option value={NIEUW}>+ Nieuwe {label.toLowerCase()}…</option>
      </select>
      {typen && (
        <input
          className="invoer"
          value={waarde}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault() // niet het hele formulier opslaan
          }}
          maxLength={maxLength}
          placeholder={`Naam van de nieuwe ${label.toLowerCase()}`}
          aria-label={`Nieuwe ${label.toLowerCase()}`}
          autoFocus
        />
      )}
    </div>
  )
}

export default KeuzeVeld
