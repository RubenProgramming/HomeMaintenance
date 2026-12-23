import { useState } from 'react'
import { CheckIcon, ChevronRightIcon, ForwardIcon } from '@heroicons/react/20/solid'
import { datumLabel, interval, urgentie } from '../../utils/datum'
import Popmenu from '../../ui/Popmenu'
import { taakMenu } from './taakMenu'
import './KlusKaart.css'

// De eerstvolgende klus van één apparaat, met de grote knop "Klaar" er direct bij.
// Staat in het apparaatpaneel en op de apparaatpagina; die taak komt daar dan niet nog eens in de lijst.
// Zelfde kleurtaal als de Klaar-kaart: te laat = dieprood, deze week = oker, anders een gewone kaart.
// Props: taak, apparaat, acties (useTaakActies), laatst? (tekst, bijv. "laatst 14 mrt")
function KlusKaart({ taak, apparaat, acties, laatst }) {
  const [bezig, setBezig] = useState(false)
  const status = urgentie(taak.nextDue)
  const toon = ['telaat', 'week'].includes(status) ? status : 'rustig'

  async function klaar() {
    setBezig(true)
    await acties.afvinken(taak)
    setBezig(false)
  }

  return (
    <section className={`kluskaart kluskaart--${toon}`} aria-label="Volgende klus">
      <div className="kluskaart__boven">
        <div className="kluskaart__tekst">
          <span className="kluskaart__label">
            Volgende klus · <strong>{datumLabel(taak.nextDue)}</strong>
          </span>
          <button type="button" className="kluskaart__titel" onClick={() => acties.openen(taak, apparaat)}>
            {taak.title}
            <ChevronRightIcon aria-hidden />
          </button>
          <span className="kluskaart__meta">{[interval(taak.every, taak.unit), laatst].filter(Boolean).join(' · ')}</span>
        </div>
        <Popmenu
          label={`Meer acties voor ${taak.title}`}
          klasse="kluskaart__meer"
          items={taakMenu({ taak, apparaat, acties })}
        />
      </div>
      <div className="kluskaart__knoppen">
        <button type="button" className="kluskaart__klaar" onClick={klaar} disabled={bezig}>
          <CheckIcon aria-hidden />
          {bezig ? 'Afvinken…' : 'Klaar'}
        </button>
        <button type="button" className="kluskaart__later" onClick={() => acties.uitstellen(taak)}>
          <ForwardIcon aria-hidden />
          Later
        </button>
      </div>
    </section>
  )
}

export default KlusKaart
