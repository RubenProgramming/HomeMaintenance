import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CheckIcon, DocumentTextIcon } from '@heroicons/react/20/solid'
import { datumLabel, formatDatum, interval, urgentie } from '../../utils/datum'
import { ruimteTekst } from './ruimtes'
import Popmenu from '../../ui/Popmenu'
import { ApparaatIcoon } from '../../ui/ApparaatTegel'
import { taakMenu } from './taakMenu'
import '../../ui/Lijst.css'

const KORT = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' })

const TIJD_VINK = 280 // ms: vinkje vult zich
const TIJD_WEG = 260 // ms: rij klapt dicht (gelijk aan Lijst.css)

function minderBeweging() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

// Eén taak als rij.
// - links het rondje: tik = klaar. Eerst animatie, dan pas het verzoek, zodat de rij
//   niet halverwege verdwijnt. Mislukt het, dan komt de rij gewoon terug.
// - een tik op de rij opent het taakoverzicht (TaakDetailSheet) met alle acties
// - ⋯-menu: afronden met details, uitstellen, bewerken, naar het apparaat, verwijderen.
//   Verwijderen klapt de rij net zo dicht als afvinken (en komt terug als het mislukt).
//
// Props: taak, apparaat?, index (voor de inloop-animatie), laatst? (datum laatst gedaan),
// apparaatIcoon? (icoon-sleutel van de categorie, voor het gekleurde icoontje voor de naam)
// acties: uit useTaakActies: { afvinken, details, uitstellen, bewerken, verwijderen }
// opApparaat: de rij staat op de pagina van het apparaat zelf (geen link, geen "Naar apparaat")
// uit: archief, alleen tonen (geen vinkje of menu)
function TaakRij({ taak, apparaat, acties, index = 0, opApparaat = false, uit = false, laatst, apparaatIcoon }) {
  const [fase, setFase] = useState('rust') // rust → aan → weg
  const navigate = useNavigate()
  const niveau = urgentie(taak.nextDue)
  const naarApparaat = `/apparaten/${taak.assetId}`

  async function vink() {
    if (fase !== 'rust') return
    setFase('aan')
    await wacht(minderBeweging() ? 0 : TIJD_VINK)
    await wegEnDan(acties.afvinken)
  }

  async function verwijder() {
    if (fase !== 'rust') return
    await wegEnDan(acties.verwijderen)
  }

  // Rij dichtklappen, dan pas de actie uitvoeren. Mislukt hij, dan komt de rij terug.
  async function wegEnDan(actie) {
    setFase('weg')
    await wacht(minderBeweging() ? 0 : TIJD_WEG)
    const gelukt = await actie(taak)
    if (!gelukt) setFase('rust')
  }

  // In een gemengde lijst (planning) telt vooral bij welk apparaat de taak hoort. Ruimte en interval
  // passen er op een telefoon niet naast: die staan alleen op een breed scherm, en altijd in het taakoverzicht.
  const meta = [
    apparaat && ruimteTekst(apparaat, { kort: true }),
    taak.every && interval(taak.every, taak.unit),
    laatst && `laatst ${KORT.format(new Date(laatst))}`,
  ].filter(Boolean).join(' · ')

  return (
    <div
      className={`rij-wrap ${fase === 'weg' ? 'rij-wrap--weg' : ''}`}
      style={{ '--i': Math.min(index, 12) }}
    >
      <div className="rij-clip">
        <div className={`rij taakrij taakrij--${niveau}`}>
          <button
            type="button"
            disabled={uit}
            className={`vinkje ${fase !== 'rust' ? 'vinkje--aan' : ''}`}
            onClick={vink}
            aria-label={`${taak.title} afronden`}
            aria-pressed={fase !== 'rust'}
          >
            <span className="vinkje__rondje">
              <CheckIcon aria-hidden />
            </span>
          </button>

          <div className="rij__hoofd">
            {uit ? (
              <span className="rij__titel">{taak.title}</span>
            ) : (
              <button type="button" className="rij__titel rij__link rij__knop" onClick={() => acties.openen(taak, apparaat)}>
                {taak.title}
              </button>
            )}
            {(apparaat || meta) && (
              <span className="rij__meta">
                {apparaat && (
                  <span className="rij__meta-sterk">
                    <ApparaatIcoon icoon={apparaatIcoon} categorie={apparaat.category} naam={apparaat.name} />
                    {apparaat.name}
                  </span>
                )}
                {apparaat && meta ? <span className="alleen-breed-tekst"> · {meta}</span> : meta}
              </span>
            )}
          </div>

          {(taak.notes || taak.links?.length > 0) && (
            // Er staat uitleg of een link bij: te lezen in het taakoverzicht
            <DocumentTextIcon className="rij__info" aria-label="Met uitleg of links" />
          )}
          <span className={`rij__datum cijfers rij__datum--${niveau}`} title={formatDatum(taak.nextDue)}>
            {datumLabel(taak.nextDue)}
          </span>

          {!uit && (
            <Popmenu
              label={`Meer acties voor ${taak.title}`}
              items={taakMenu({
                taak,
                apparaat,
                acties,
                onVerwijder: verwijder,
                // Op de apparaatpagina zelf heeft "Naar apparaat" geen zin
                onApparaat: opApparaat ? undefined : () => navigate(naarApparaat),
              })}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function wacht(ms) {
  return new Promise((klaar) => setTimeout(klaar, ms))
}

export default TaakRij
