import { useState } from 'react'
import { zetStatus } from './api'
import { STATUSSEN } from './regels'
import { formatDatum } from '../../utils/datum'
import { bedragUitForm, euro, isVerborgen, naarInvoer } from '../../utils/geld'
import { GrootBedrag } from '../../ui/FinTegel'
import GeldVeld from '../../ui/GeldVeld'
import KleinFormulier from '../../ui/KleinFormulier'
import MeerDetails from '../../ui/MeerDetails'
import './Toeslagen.css'

// Eén toeslag: hoeveel, waarom, en wat je ermee deed.
function ToeslagSheet({ jaar, toeslag, rekenhulp, onOpgeslagen, onSluit }) {
  const [status, setStatus] = useState(toeslag.status ?? '')
  const [ontvangt, setOntvangt] = useState(naarInvoer(toeslag.received))

  async function bewaar() {
    await zetStatus(jaar, toeslag.kind, { status: status || null, received: status === 'done' ? bedragUitForm(ontvangt, 'Wat je per maand krijgt') : null })
    onOpgeslagen('Opgeslagen')
  }

  return (
    <KleinFormulier titel={`${toeslag.name} ${jaar}`} bewaar={bewaar} onSluit={onSluit}>
      <div className="toeslag">
        {toeslag.outcome === 'yes' && <GrootBedrag bedrag={euro(toeslag.monthly, { rond: true })}>per maand, ongeveer. Heel {jaar}: {euro(toeslag.yearly, { rond: true })}</GrootBedrag>}
        {toeslag.change && <p className="toeslag__let-op">{isVerborgen() ? 'Dit past niet meer bij wat wij nu schatten.' : toeslag.change}</p>}
        <p>{toeslag.reason}</p>
        {toeslag.notes.map((tekst) => <p key={tekst}>{tekst}</p>)}
        <p>
          <a href={rekenhulp} target="_blank" rel="noreferrer">Proefberekening bij de Belastingdienst</a>
        </p>
      </div>
      <div className="velden">
        <label className="veld">
          <span className="veld__label">Wat heb je gedaan?</span>
          <select className="invoer" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSSEN.map(([id, tekst]) => <option key={id} value={id}>{tekst}</option>)}
          </select>
        </label>
        {status === 'done' && <GeldVeld label="Wat je per maand krijgt" waarde={ontvangt} onChange={setOntvangt} hint="Dan zie je het hier als dit niet meer past bij je inkomen. Zo voorkom je dat je moet terugbetalen." />}
      </div>
      {toeslag.sources.length > 0 && (
        <MeerDetails titel="Waar de bedragen vandaan komen">
          <ul className="toeslag__bronnen">
            {toeslag.sources.map((bron) => (
              <li key={bron}><a href={bron} target="_blank" rel="noreferrer">{new URL(bron).hostname.replace(/^www\./, '')}</a></li>
            ))}
          </ul>
          <p className="veld__hint">Nagekeken op {formatDatum(toeslag.checkedAt)}.</p>
        </MeerDetails>
      )}
    </KleinFormulier>
  )
}

export default ToeslagSheet
