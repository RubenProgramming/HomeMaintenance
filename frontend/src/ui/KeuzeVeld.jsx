import { useState } from 'react'
import { PlusIcon } from '@heroicons/react/20/solid'

// Eén waarde kiezen uit een lijst (bijv. categorie), als knopjes in plaats van een verstopt lijstje.
// Nog eens tikken = niets gekozen. "+ Nieuw" opent een veld om een eigen naam te typen;
// die komt na opslaan vanzelf in de lijst (zie routers/labels.py).
// Props: label, opties (namen), waarde ('' = niets), onChange(naam), maxLength
function KeuzeVeld({ label, opties, waarde, onChange, maxLength = 60 }) {
  const zelfde = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const inLijst = !waarde || opties.some((o) => zelfde(o, waarde))
  const [typen, setTypen] = useState(false)
  // Een eigen naam die (nog) niet in de lijst staat, ook als knopje tonen
  const alle = inLijst || typen ? opties : [...opties, waarde]

  return (
    <div className="veld">
      <span className="veld__label">{label}</span>
      <div className="keuzes" role="radiogroup" aria-label={label}>
        {alle.map((naam) => (
          <button
            key={naam}
            type="button"
            role="radio"
            className="keuze"
            aria-checked={!typen && Boolean(waarde) && zelfde(naam, waarde)}
            onClick={() => {
              setTypen(false)
              onChange(waarde && zelfde(naam, waarde) ? '' : naam)
            }}
          >
            {naam}
          </button>
        ))}
        <button
          type="button"
          className="keuze keuze--plus"
          aria-pressed={typen}
          onClick={() => {
            setTypen(true)
            onChange('')
          }}
        >
          <PlusIcon aria-hidden />
          Nieuw
        </button>
      </div>
      {typen && (
        <input
          className="invoer"
          value={waarde}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault() // niet het hele formulier opslaan
          }}
          maxLength={maxLength}
          placeholder="Naam van de nieuwe categorie"
          aria-label={`Nieuwe ${label.toLowerCase()}`}
          autoFocus
        />
      )}
    </div>
  )
}

export default KeuzeVeld
