import { useState } from 'react'
import { CheckIcon } from '@heroicons/react/20/solid'
import { naarStappen } from '../utils/stappen'

// Uitleg bij een taak tonen. Staat er meer dan één regel? Dan is het een stappenplan:
// genummerde stappen die je tijdens de klus kunt aftikken. Dat aftikken wordt niet opgeslagen;
// het is alleen een geheugensteun zolang je bezig bent.
function Stappen({ tekst }) {
  const stappen = naarStappen(tekst)
  const [klaar, setKlaar] = useState(() => new Set())

  if (stappen.length < 2) return <p className="stappen__tekst">{tekst}</p>

  function wissel(i) {
    const nieuw = new Set(klaar)
    if (nieuw.has(i)) nieuw.delete(i)
    else nieuw.add(i)
    setKlaar(nieuw)
  }

  return (
    <ol className="stappen">
      {stappen.map((stap, i) => (
        <li key={i}>
          <button type="button" className="stappen__stap" aria-pressed={klaar.has(i)} onClick={() => wissel(i)}>
            <span className="stappen__nr cijfers" aria-hidden>
              {klaar.has(i) ? <CheckIcon /> : i + 1}
            </span>
            <span className="stappen__regel">{stap}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export default Stappen
