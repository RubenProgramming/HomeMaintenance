import { useContext, useState } from 'react'
import { Link } from 'react-router'
import { ChevronRightIcon } from '@heroicons/react/24/outline'
import { getToeslagen } from './api'
import { label, totaalTekst, uitkomst, waarInvullen } from './regels'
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
import Rij, { Label } from '../../ui/Rij'
import ToeslagSheet from './ToeslagSheet'
import '../../ui/Lijst.css'
import '../../ui/Financien.css'
import './Toeslagen.css'

const JA_NEE = (waarde) => (waarde == null ? null : waarde ? 'Ja' : 'Nee')

const SITUATIE = '/instellingen/situatie'

// Waar we mee rekenen, en waar je het wijzigt: [naam, adres, waarde (leeg = onbekend), uitleg]
function regelsVan({ partner, income, partnerIncome, assets, partnerAssets, owner, rent }) {
  const bedrag = (veld) => (veld.value == null ? null : heleEuros(veld.value))
  return [
    ['Je inkomen', '/financien/inkomen', bedrag(income), income.note],
    ['Je vermogen', '/financien/vermogen', bedrag(assets), assets.note],
    ['Toeslagpartner', SITUATIE, JA_NEE(partner)],
    partner && ['Inkomen partner', SITUATIE, bedrag(partnerIncome)],
    partner && ['Vermogen partner', SITUATIE, bedrag(partnerAssets)],
    ['Eigen huis', SITUATIE, JA_NEE(owner.value)],
    owner.value === false && ['Kale huur', SITUATIE, bedrag(rent)],
  ].filter(Boolean)
}

// Waar je recht op hebt, per jaar. De berekening en de uitleg komen van de backend.
function Toeslagen() {
  const { versie, ververs } = useContext(AppContext)
  const [jaar, setJaar] = useState(null) // null = dit jaar
  const { data, traag, fout, herlaad } = useApi(() => getToeslagen(jaar), `${versie}:${jaar}`, { bewaar: `toeslagen:${jaar ?? ''}` })
  const { melding, toon, sluit, ongedaan } = useMelding()
  const [open, setOpen] = useState(null) // null | soort toeslag

  const kop = <FinKop titel="Toeslagen" terug={['/financien', 'Mijn financiën']} />
  if (!data) return <>{kop}{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={4} bedrag />}</>

  const toeslag = data.benefits.find((t) => t.kind === open)
  const invullen = waarInvullen(data.benefits)
  function gewijzigd(tekst) {
    herlaad()
    ververs()
    toon({ tekst })
  }

  return (
    <>
      {kop}
      <JaarKeuze jaren={data.years} jaar={data.year} onKies={setJaar} uitleg={data.applyUntil && `aanvragen kan tot en met ${formatDatum(data.applyUntil)}`} />
      <GrootBedrag bedrag={data.monthly ? heleEuros(data.monthly) : invullen.length ? '–' : heleEuros(0)}>{totaalTekst(data)}</GrootBedrag>
      {invullen.map(({ naar, tekst }) => (
        <Link key={naar} to={naar} className="fin-letop">
          <span>{tekst}</span>
          <ChevronRightIcon aria-hidden />
        </Link>
      ))}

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
          <h2 className="inkomen__kop">Waar we mee rekenen</h2>
          <dl className="opbouw">
            {regelsVan(data.situation).map(([naam, naar, waarde, uitleg]) => (
              <div key={naam}>
                <dt><Link to={naar}>{naam}</Link>{uitleg && <small>{uitleg}</small>}</dt>
                <dd className="cijfers">{waarde ?? <span className="zwak-tekst">Onbekend</span>}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {toeslag && <ToeslagSheet jaar={data.year} toeslag={toeslag} rekenhulp={data.calculator} onOpgeslagen={gewijzigd} onSluit={() => setOpen(null)} />}
      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

export default Toeslagen
