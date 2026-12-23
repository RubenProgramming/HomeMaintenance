import { useState } from 'react'
import { ChevronDownIcon } from '@heroicons/react/20/solid'
import { dagenTot } from '../../utils/datum'
import TaakRij from './TaakRij'
import '../../ui/Lijst.css'
import './Planning.css'

// Wat komt eraan? Alle taken op een tijdlijn, in bakjes:
// te laat · deze week · komende weken · volgende 3 maanden · later (ingeklapt).
// Elke rij is een gewone TaakRij: afvinken, uitstellen en bewerken werken net als overal.
const GROEPEN = [
  { id: 'telaat', titel: 'Te laat', past: (d) => d < 0 },
  { id: 'week', titel: 'Deze week', past: (d) => d <= 7 },
  { id: 'weken', titel: 'Komende weken', past: (d) => d <= 31 },
  { id: 'maanden', titel: 'Volgende 3 maanden', past: (d) => d <= 92 },
  { id: 'later', titel: 'Later', past: () => true },
]

// Props: taken (gesorteerd op datum), apparaatPerId, icoon(apparaat), acties (useTaakActies)
function Planning({ taken, apparaatPerId, icoon, acties }) {
  const [laterOpen, setLaterOpen] = useState(false)

  const bakjes = Object.fromEntries(GROEPEN.map((g) => [g.id, []]))
  const zonderDatum = []
  for (const taak of taken) {
    const d = dagenTot(taak.nextDue)
    if (d === null) zonderDatum.push(taak)
    else bakjes[GROEPEN.find((g) => g.past(d)).id].push(taak)
  }

  let index = 0 // doorlopend, voor de inloop-animatie
  function rijen(lijst) {
    return lijst.map((taak) => {
      const apparaat = apparaatPerId[taak.assetId]
      return (
        <TaakRij
          key={`${taak._id}-${taak.nextDue}`}
          taak={taak}
          apparaat={apparaat}
          apparaatIcoon={icoon(apparaat)}
          index={index++}
          acties={acties}
        />
      )
    })
  }

  // "Later" pas tonen op verzoek, tenzij er verder niets op de planning staat
  const alleenLater = GROEPEN.every((g) => g.id === 'later' || bakjes[g.id].length === 0)
  const toonLater = laterOpen || alleenLater

  return (
    <div className="planning">
      {GROEPEN.filter((g) => g.id !== 'later' && bakjes[g.id].length > 0).map((g) => (
        <section key={g.id} className={`planning__groep planning__groep--${g.id}`} aria-label={g.titel}>
          <h3 className="planning__kop">
            {g.titel} <span className="cijfers">{bakjes[g.id].length}</span>
          </h3>
          <div className="lijst">{rijen(bakjes[g.id])}</div>
        </section>
      ))}

      {bakjes.later.length > 0 &&
        (toonLater ? (
          <section className="planning__groep" aria-label="Later">
            <h3 className="planning__kop">
              Later <span className="cijfers">{bakjes.later.length}</span>
            </h3>
            <div className="lijst">{rijen(bakjes.later)}</div>
          </section>
        ) : (
          <button type="button" className="btn planning__meer" onClick={() => setLaterOpen(true)}>
            <ChevronDownIcon aria-hidden />
            Later ({bakjes.later.length})
          </button>
        ))}

      {zonderDatum.length > 0 && (
        <section className="planning__groep" aria-label="Zonder datum">
          <h3 className="planning__kop">
            Zonder datum <span className="cijfers">{zonderDatum.length}</span>
          </h3>
          <div className="lijst">{rijen(zonderDatum)}</div>
        </section>
      )}
    </div>
  )
}

export default Planning
