import { useState } from 'react'
import { CheckIcon, ChevronRightIcon, ForwardIcon } from '@heroicons/react/20/solid'
import { datumLabel, urgentie } from '../utils/datum'
import ApparaatTegel from './ApparaatTegel'
import './KlaarKaart.css'

// De kaart bovenaan Mijn huis: de klus die nu het meest dringend is, met één grote knop "Klaar".
// - Te laat: terracotta. Deze week: oker.
// - Meer dan één klus? Dan staat er "1 van 3" en kun je doorbladeren met "Volgende".
// Props:
// - taak, apparaat, icoon (sleutel uit categorieIconen)
// - nummer, totaal, onVolgende: doorbladeren (alleen als totaal > 1)
// - onKlaar(taak) → true/false; onLater(taak); onApparaat(apparaat): het apparaatpaneel openen
function KlaarKaart({ taak, apparaat, icoon, nummer = 1, totaal = 1, onVolgende, onKlaar, onLater, onApparaat }) {
  const [bezig, setBezig] = useState(false)
  const soort = urgentie(taak.nextDue) === 'telaat' ? 'telaat' : 'week'

  async function klaar() {
    setBezig(true)
    const gelukt = await onKlaar(taak)
    // Gelukt: de pagina laadt opnieuw en deze kaart maakt plaats voor de volgende
    if (!gelukt) setBezig(false)
  }

  return (
    <section className={`klaarkaart klaarkaart--${soort}`} aria-label="Nu doen">
      <div className="klaarkaart__boven">
        <span>{soort === 'telaat' ? 'Nu doen' : 'Binnenkort'}</span>
        {totaal > 1 && (
          <button type="button" className="klaarkaart__volgende" onClick={onVolgende}>
            {nummer} van {totaal}
            <ChevronRightIcon aria-hidden />
          </button>
        )}
      </div>

      <button type="button" className="klaarkaart__apparaat" onClick={() => onApparaat(apparaat)}>
        <ApparaatTegel icoon={icoon} categorie={apparaat?.category} naam={apparaat?.name ?? taak.title} groot />
        <span className="klaarkaart__tekst">
          <span className="klaarkaart__titel serif">{taak.title}</span>
          <span className="klaarkaart__meta">
            {apparaat?.name} · <strong>{datumLabel(taak.nextDue)}</strong>
          </span>
        </span>
      </button>

      <div className="klaarkaart__knoppen">
        <button type="button" className="klaarkaart__klaar" onClick={klaar} disabled={bezig}>
          <CheckIcon aria-hidden />
          {bezig ? 'Afvinken…' : 'Klaar'}
        </button>
        <button type="button" className="klaarkaart__later" onClick={() => onLater(taak)} aria-label={`${taak.title} uitstellen`}>
          <ForwardIcon aria-hidden />
          Later
        </button>
      </div>
    </section>
  )
}

// Geen achterstand en niets deze week: een rustige, groene kaart met wat er hierna komt
export function AllesBijKaart({ volgende, apparaat }) {
  return (
    <section className="klaarkaart klaarkaart--goed" aria-label="Status">
      <div className="klaarkaart__apparaat klaarkaart__apparaat--stil">
        <span className="klaarkaart__vink" aria-hidden>
          <CheckIcon />
        </span>
        <span className="klaarkaart__tekst">
          <span className="klaarkaart__titel serif">Alles is bij</span>
          <span className="klaarkaart__meta">
            {volgende
              ? <>Volgende: {volgende.title.toLowerCase()}{apparaat ? ` (${apparaat.name})` : ''}, {datumLabel(volgende.nextDue)}</>
              : 'Voeg onderhoud toe, dan houdt de app het voor je bij.'}
          </span>
        </span>
      </div>
    </section>
  )
}

export default KlaarKaart
