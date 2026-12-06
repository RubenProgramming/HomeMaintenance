import { useRef, useState } from 'react'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ForwardIcon } from '@heroicons/react/20/solid'
import { datumLabel, urgentie } from '../utils/datum'
import ApparaatTegel from './ApparaatTegel'
import './KlaarKaart.css'

// De kaart bovenaan Mijn huis: de klus die nu het meest dringend is, met één grote knop "Klaar".
// - Te laat: terracotta. Deze week: oker.
// - Meer dan één klus? Doorbladeren met ‹ › bovenin, de puntjes, of opzij vegen over de kaart.
// Props:
// - taak, apparaat, icoon (sleutel uit categorieIconen)
// - nummer (vanaf 1), totaal, onNaar(index, richting): naar een andere klus (richting -1 of 1)
// - richting: waar deze kaart vandaan kwam (voor de inschuif-animatie)
// - onKlaar(taak) → true/false; onLater(taak); onApparaat(apparaat): het apparaatpaneel openen
const MAX_PUNTJES = 8

function KlaarKaart({ taak, apparaat, icoon, nummer = 1, totaal = 1, richting = 0, onNaar, onKlaar, onLater, onApparaat }) {
  const [bezig, setBezig] = useState(false)
  const soort = urgentie(taak.nextDue) === 'telaat' ? 'telaat' : 'week'
  const index = nummer - 1
  const meer = totaal > 1

  function vorige() {
    onNaar((index - 1 + totaal) % totaal, -1)
  }
  function volgende() {
    onNaar((index + 1) % totaal, 1)
  }

  // Opzij vegen: de inhoud schuift mee met je vinger; ver genoeg = vorige of volgende klus.
  // Alleen horizontaal: verticaal blijft de pagina gewoon scrollen.
  const veeg = useRef(null)
  const inhoud = useRef(null)
  function begin(e) {
    if (!meer || e.touches.length !== 1) return
    veeg.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, bezig: false }
  }
  function beweeg(e) {
    const v = veeg.current
    if (!v) return
    const dx = e.touches[0].clientX - v.x
    const dy = e.touches[0].clientY - v.y
    if (!v.bezig) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      if (Math.abs(dy) > Math.abs(dx)) {
        veeg.current = null // verticaal: scrollen
        return
      }
      v.bezig = true
    }
    v.dx = dx
    inhoud.current.style.transition = 'none'
    inhoud.current.style.transform = `translateX(${dx * 0.6}px)`
    inhoud.current.style.opacity = String(1 - Math.min(Math.abs(dx) / 400, 0.4))
  }
  function einde() {
    const v = veeg.current
    veeg.current = null
    if (!v?.bezig) return
    inhoud.current.style.transition = ''
    inhoud.current.style.transform = ''
    inhoud.current.style.opacity = ''
    if (v.dx < -50) volgende()
    else if (v.dx > 50) vorige()
  }

  async function klaar() {
    setBezig(true)
    const gelukt = await onKlaar(taak)
    // Gelukt: de pagina laadt opnieuw en deze kaart maakt plaats voor de volgende
    if (!gelukt) setBezig(false)
  }

  return (
    <section
      className={`klaarkaart klaarkaart--${soort} ${richting ? 'klaarkaart--blader' : ''}`}
      aria-label="Nu doen"
      aria-roledescription={meer ? 'carrousel' : undefined}
      onTouchStart={begin}
      onTouchMove={beweeg}
      onTouchEnd={einde}
      onTouchCancel={einde}
    >
      <div className="klaarkaart__boven">
        <span>{soort === 'telaat' ? 'Nu doen' : 'Binnenkort'}</span>
        {meer && (
          <div className="klaarkaart__blader">
            <button type="button" className="klaarkaart__pijl" onClick={vorige} aria-label="Vorige klus">
              <ChevronLeftIcon aria-hidden />
            </button>
            <span className="klaarkaart__teller cijfers" aria-live="polite">
              {nummer} van {totaal}
            </span>
            <button type="button" className="klaarkaart__pijl" onClick={volgende} aria-label="Volgende klus">
              <ChevronRightIcon aria-hidden />
            </button>
          </div>
        )}
      </div>

      <div
        ref={inhoud}
        className={`klaarkaart__inhoud ${richting ? `klaarkaart__inhoud--${richting > 0 ? 'rechts' : 'links'}` : ''}`}
      >
      <button type="button" className="klaarkaart__apparaat" onClick={() => onApparaat(apparaat)}>
        <ApparaatTegel icoon={icoon} categorie={apparaat?.category} naam={apparaat?.name ?? taak.title} groot />
        <span className="klaarkaart__tekst">
          <span className="klaarkaart__titel serif">{taak.title}</span>
          <span className="klaarkaart__meta">
            {apparaat?.name} · <strong>{datumLabel(taak.nextDue)}</strong>
          </span>
        </span>
      </button>
      </div>

      {meer && totaal <= MAX_PUNTJES && (
        <div className="klaarkaart__puntjes" role="group" aria-label="Kies een klus">
          {Array.from({ length: totaal }, (_, i) => (
            <button
              key={i}
              type="button"
              className="klaarkaart__puntje"
              aria-current={i === index}
              aria-label={`Klus ${i + 1}`}
              onClick={() => i !== index && onNaar(i, i > index ? 1 : -1)}
            />
          ))}
        </div>
      )}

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
