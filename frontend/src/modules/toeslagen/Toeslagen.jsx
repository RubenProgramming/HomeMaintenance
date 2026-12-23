import { useContext, useState } from 'react'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import { getToeslagen } from './api'
import { label, totaalTekst, uitkomst } from './regels'
import { useApi } from '../../hooks/useApi'
import { useMelding } from '../../hooks/useMelding'
import { formatDatum } from '../../utils/datum'
import { heleEuros } from '../../utils/geld'
import { AppContext } from '../../ui/appContext'
import FinKop from '../../ui/FinKop'
import { GrootBedrag } from '../../ui/FinTegel'
import JaarKeuze from '../../ui/JaarKeuze'
import { LijstFout, LijstLaden } from '../../ui/LijstStatus'
import Melding from '../../ui/Melding'
import Personen from '../../ui/Personen'
import Rij, { Label } from '../../ui/Rij'
import SituatieSheet from './SituatieSheet'
import ToeslagSheet from './ToeslagSheet'
import '../../ui/Lijst.css'
import '../../ui/Financien.css'
import './Toeslagen.css'

const JA_NEE = (waarde) => (waarde == null ? null : waarde ? 'Ja' : 'Nee')

// Wat er over je situatie bekend is; leeg = nog invullen
function regelsVan({ partner, income, partnerIncome, assets, partnerAssets, owner, rent }) {
  const bedrag = (veld) => (veld.value == null ? null : heleEuros(veld.value))
  return [
    ['Toeslagpartner', JA_NEE(partner)],
    ['Je inkomen', bedrag(income)],
    partner && ['Inkomen partner', bedrag(partnerIncome)],
    ['Je vermogen', bedrag(assets)],
    partner && ['Vermogen partner', bedrag(partnerAssets)],
    ['Eigen huis', JA_NEE(owner.value)],
    owner.value === false && ['Kale huur', bedrag(rent)],
  ].filter(Boolean)
}

// Waar je recht op hebt, per jaar. De berekening en de uitleg komen van de backend.
function Toeslagen() {
  const { versie, ververs } = useContext(AppContext)
  const [jaar, setJaar] = useState(null) // null = dit jaar
  const { data, traag, fout, herlaad } = useApi(() => getToeslagen(jaar), `${versie}:${jaar}`, { bewaar: `toeslagen:${jaar ?? ''}` })
  const { melding, toon, sluit, ongedaan } = useMelding()
  const [open, setOpen] = useState(null) // null | 'situatie' | soort toeslag

  const kop = <FinKop titel="Toeslagen" terug={['/financien', 'Mijn financiën']} />
  if (!data) return <>{kop}{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={4} bedrag />}</>

  const toeslag = data.benefits.find((t) => t.kind === open)
  const mist = new Set(data.benefits.flatMap((t) => t.missing))
  const mistSituatie = [...mist].some((wat) => !wat.endsWith('irthDate'))
  const mistGeboren = mist.has('birthDate') || mist.has('childBirthDate')
  function gewijzigd(tekst) {
    herlaad()
    ververs()
    toon({ tekst })
  }

  return (
    <>
      {kop}
      <JaarKeuze jaren={data.years} jaar={data.year} onKies={setJaar} uitleg={data.applyUntil && `aanvragen kan tot en met ${formatDatum(data.applyUntil)}`} />
      <GrootBedrag bedrag={data.monthly ? heleEuros(data.monthly) : mist.size ? '–' : heleEuros(0)}>{totaalTekst(data)}</GrootBedrag>
      {mistSituatie && (
        <button type="button" className="fin-letop" onClick={() => setOpen('situatie')}>
          <span>Vul je situatie aan om te zien waar je recht op hebt</span>
          <ChevronRightIcon aria-hidden />
        </button>
      )}

      <div className="kolommen">
        <div>
          <div className="lijst">
            {data.benefits.map((t, i) => {
              const l = label(t)
              return (
                <Rij
                  key={t.kind}
                  index={i}
                  titel={t.name}
                  onOpen={() => setOpen(t.kind)}
                  labels={l && <Label toon={l.toon}>{l.tekst}</Label>}
                  bedrag={t.outcome === 'yes' ? uitkomst(t) : <span className="zwak-tekst">{uitkomst(t)}</span>}
                  klein={t.outcome === 'yes' && 'per maand'}
                />
              )
            })}
          </div>
          <p className="toeslagen__uitleg">
            Dit is een schatting met de gegevens in de app. De Belastingdienst rekent met je hele inkomen van {data.year}. Doe
            daarom altijd eerst de <a href={data.calculator} target="_blank" rel="noreferrer">proefberekening</a>.
          </p>
        </div>

        <div className="kolommen__zij toeslagen__zij">
          <h2 className="inkomen__kop">Je situatie in {data.year}</h2>
          <dl className="opbouw">
            {regelsVan(data.situation).map(([naam, waarde]) => (
              <div key={naam}>
                <dt>{naam}</dt>
                <dd className="cijfers">{waarde ?? <span className="zwak-tekst">Onbekend</span>}</dd>
              </div>
            ))}
          </dl>
          <button type="button" className="btn" onClick={() => setOpen('situatie')}>Wijzigen</button>
          <h2 className="inkomen__kop">Wie wonen er in huis</h2>
          {mistGeboren && <p className="gedempt-tekst">Vul de geboortedatum aan: daar hangt het bedrag van af.</p>}
          <Personen toon={toon} />
        </div>
      </div>

      {open === 'situatie' && <SituatieSheet jaar={data.year} situatie={data.situation} onOpgeslagen={gewijzigd} onSluit={() => setOpen(null)} />}
      {toeslag && <ToeslagSheet jaar={data.year} toeslag={toeslag} rekenhulp={data.calculator} onOpgeslagen={gewijzigd} onSluit={() => setOpen(null)} />}
      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

export default Toeslagen
