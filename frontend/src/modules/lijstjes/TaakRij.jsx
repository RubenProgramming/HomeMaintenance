import { useState } from 'react'
import { CheckIcon, DocumentTextIcon } from '@heroicons/react/20/solid'
import { datumLabel, formatDatum, urgentie } from '../../utils/datum'
import { stappenKlaar } from './regels'
import '../../ui/Lijst.css'

const TIJD_VINK = 280 // ms: vinkje vult zich
const TIJD_WEG = 260 // ms: rij klapt dicht (gelijk aan Lijst.css)
const wacht = (ms) => new Promise((klaar) => setTimeout(klaar, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : ms))

// Eén taak op een lijstje. Het rondje vinkt af (of zet terug), een tik op de rest opent het formulier.
// onVink(): true als het gelukt is; anders komt de rij terug.
function TaakRij({ taak, index, onVink, onOpen }) {
  const [fase, setFase] = useState('rust') // rust → om → weg
  const klaar = Boolean(taak.doneAt)
  const aan = klaar !== (fase !== 'rust')
  const stappen = stappenKlaar(taak)
  const niveau = !klaar && taak.dueDate ? urgentie(taak.dueDate) : null

  async function vink() {
    if (fase !== 'rust') return
    setFase('om')
    await wacht(TIJD_VINK)
    setFase('weg')
    await wacht(TIJD_WEG)
    if (!(await onVink())) setFase('rust')
  }

  return (
    <div className={`rij-wrap ${fase === 'weg' ? 'rij-wrap--weg' : ''}`} style={{ '--i': Math.min(index, 12) }}>
      <div className="rij-clip">
        <div className={`rij taakrij ${niveau ? `taakrij--${niveau}` : ''} ${klaar ? 'rij--uit' : ''}`}>
          <button type="button" className={`vinkje ${aan ? 'vinkje--aan' : ''}`} onClick={vink} aria-label={`${taak.title} ${klaar ? 'weer openzetten' : 'afronden'}`} aria-pressed={aan}>
            <span className="vinkje__rondje"><CheckIcon aria-hidden /></span>
          </button>
          <div className="rij__hoofd">
            <button type="button" className="rij__titel rij__link rij__knop" onClick={onOpen}>{taak.title}</button>
            {stappen && <span className="rij__meta cijfers">{stappen}</span>}
          </div>
          {taak.notes && <DocumentTextIcon className="rij__info" aria-label="Met notitie" />}
          {niveau && (
            <span className={`rij__datum lijstje__datum cijfers rij__datum--${niveau}`} title={formatDatum(taak.dueDate)}>{datumLabel(taak.dueDate)}</span>
          )}
        </div>
      </div>
    </div>
  )
}

export default TaakRij
