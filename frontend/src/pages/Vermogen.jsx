import { useContext, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { ArchiveBoxIcon, ArrowTrendingUpIcon, BuildingLibraryIcon, ChevronRightIcon, HomeModernIcon, PlusIcon, ScaleIcon, ShieldCheckIcon } from '@heroicons/react/24/outline'
import { getVermogen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { formatDatum } from '../utils/datum'
import { euro } from '../utils/geld'
import { bijdrage, GROEPEN, isDicht, oudeStanden, REKENING_SOORTEN, vermogenGroepen, verschilDitJaar } from '../utils/vermogen'
import { AppContext } from '../ui/appContext'
import FinKop from '../ui/FinKop'
import FinTegel, { GrootBedrag } from '../ui/FinTegel'
import Info from '../ui/Info'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import MeerDetails from '../ui/MeerDetails'
import Melding from '../ui/Melding'
import RekeningPaneel from '../ui/RekeningPaneel'
import RekeningSheet from '../ui/RekeningSheet'
import '../ui/Lijst.css'
import '../ui/Formulier.css' // de uitklapper (MeerDetails)
import './VasteLasten.css' // rijen en het welkomstvak delen we met Vaste lasten
import '../ui/Financien.css'

// Drie pagina's, van groot naar klein: Vermogen (tegel per groep), een groep (lijst), één rekening.
// Ze delen dezelfde gegevens, dus doorklikken gaat zonder laden.
// Wat in box 3 hoort staat vanzelf ook bij Aangifte (zelfde cijfers, zie backend/vermogen.py).

const TEGEL = {
  bank: [BuildingLibraryIcon, '#4f7d95', 'rekening', 'rekeningen'],
  beleggingen: [ArrowTrendingUpIcon, '#6b8a35', 'rekening', 'rekeningen'],
  pensioen: [ShieldCheckIcon, '#7d5f8f', 'rekening', 'rekeningen'],
  huis: [HomeModernIcon, '#8a6a4f', 'woning', 'woningen'],
  bezit: [ArchiveBoxIcon, '#a8742a', 'bezitting', 'bezittingen'],
  schulden: [ScaleIcon, '#a8423a', 'schuld', 'schulden'],
}
const rond = (centen) => (centen === null ? '–' : euro(centen, { rond: true }))
const groepAdres = (id) => `/financien/vermogen/${id}`

function useVermogen() {
  const { versie } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const api = useApi(getVermogen, versie, { bewaar: 'vermogen' })
  function gewijzigd(tekst) {
    api.herlaad()
    if (tekst) toon({ tekst })
  }
  return { ...api, gewijzigd, meldingen: <Melding melding={melding} sluit={sluit} /> }
}

function Vermogen() {
  const { data, traag, fout, herlaad, gewijzigd, meldingen } = useVermogen()
  const [nieuw, setNieuw] = useState(false)

  const kop = <FinKop titel="Vermogen" terug={['/financien', 'Mijn financiën']} toevoegen={{ label: 'Toevoegen aan vermogen', onKies: () => setNieuw(true) }} />
  const onder = <>{nieuw && <RekeningSheet onOpgeslagen={gewijzigd} onSluit={() => setNieuw(false)} />}{meldingen}</>
  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={4} />}{onder}</>

  if (data.accounts.length === 0) {
    return (
      <>
        {kop}
        <section className="lasten__welkom">
          <BuildingLibraryIcon aria-hidden />
          <h2>Wat heb je bij elkaar?</h2>
          <p>Voeg je rekeningen, beleggingen en schulden toe. Je ziet dan je totale vermogen, en de cijfers voor box 3 staan vanzelf bij Aangifte.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setNieuw(true)}>
            <PlusIcon aria-hidden />
            Rekening of bezit toevoegen
          </button>
        </section>
        {onder}
      </>
    )
  }

  const verschil = verschilDitJaar(data)
  const mist = data.now.missing
  const [oud] = oudeStanden(data.accounts)
  const dicht = data.accounts.filter((r) => isDicht(r))
  return (
    <>
      {kop}
      <GrootBedrag bedrag={rond(data.now.total)}>
        {verschil === null ? 'na aftrek van schulden' : `${verschil < 0 ? '−' : '+'} ${rond(Math.abs(verschil))} sinds 1 januari`}
      </GrootBedrag>
      {mist.length > 0 && <p className="vermogen__mist">Nog zonder stand, dus niet meegeteld: {mist.join(', ')}.</p>}
      {oud && (
        <Link to={`/financien/rekening/${oud._id}`} className="fin-letop">
          <span>De stand van {oud.name} is van {formatDatum(oud.current.date)}</span>
          <ChevronRightIcon aria-hidden />
        </Link>
      )}

      <div className="huistegels">
        {vermogenGroepen(data.accounts).map((g, i) => {
          const [icoon, kleur, een, meer] = TEGEL[g.id]
          const n = g.rekeningen.length
          return <FinTegel key={g.id} naar={groepAdres(g.id)} icoon={icoon} kleur={kleur} naam={g.label} cijfer={rond(g.totaal)} klein={`${n} ${n === 1 ? een : meer}`} index={i} />
        })}
      </div>

      <div className="fin-uitklap">
        {data.history.length > 0 && (
          <MeerDetails titel="Verloop per jaar">
            <dl className="opbouw">
              {data.history.map((h) => (
                <div key={h.date}>
                  <dt>
                    1 januari {h.date.slice(0, 4)}
                    {h.missing.length > 0 && <Info label="Niet compleet">Zonder {h.missing.join(', ')}: daarvan is de stand op die dag niet ingevuld.</Info>}
                  </dt>
                  <dd className="cijfers">{rond(h.total)}</dd>
                </div>
              ))}
            </dl>
          </MeerDetails>
        )}
        {dicht.length > 0 && (
          <MeerDetails titel="Niet meer actief" samenvatting={String(dicht.length)}>
            <Rekeningen rekeningen={dicht} />
          </MeerDetails>
        )}
      </div>
      {onder}
    </>
  )
}

// Eén groep, bijvoorbeeld al je rekeningen of al je beleggingsrekeningen
export function VermogenGroep() {
  const { groep: id } = useParams()
  const { data, traag, fout, herlaad, gewijzigd, meldingen } = useVermogen()
  const [nieuw, setNieuw] = useState(false)
  const label = GROEPEN.find(([g]) => g === id)?.[1]
  if (!label) return <Navigate to="/financien/vermogen" replace />

  const soort = Object.keys(REKENING_SOORTEN).find((s) => REKENING_SOORTEN[s].groep === id)
  const groep = data && vermogenGroepen(data.accounts).find((g) => g.id === id)
  return (
    <>
      <FinKop titel={label} terug={['/financien/vermogen', 'Vermogen']} toevoegen={{ label: `Toevoegen bij ${label}`, onKies: () => setNieuw(true) }} />
      {!data ? (
        fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} />
      ) : groep ? (
        <>
          <GrootBedrag bedrag={rond(groep.totaal)}>{groep.rekeningen.length > 1 ? 'samen' : null}</GrootBedrag>
          <Rekeningen rekeningen={groep.rekeningen} />
        </>
      ) : (
        <p className="gedempt-tekst">Hier staat nog niets. Voeg iets toe met de plus.</p>
      )}
      {nieuw && <RekeningSheet soort={soort} onOpgeslagen={gewijzigd} onSluit={() => setNieuw(false)} />}
      {meldingen}
    </>
  )
}

function Rekeningen({ rekeningen }) {
  return (
    <div className="lijst">
      {rekeningen.map((r, i) => {
        const bedrag = bijdrage(r)
        return (
          <div key={r._id} className="rij-wrap" style={{ '--i': Math.min(i, 12) }}>
            <div className="rij-clip">
              <div className="rij lasten__rij">
                <span className="rij__hoofd">
                  <Link to={`/financien/rekening/${r._id}`} className="rij__titel rij__link">{r.name}</Link>
                  {r.closedAt && <span className="rij__meta">Tot {formatDatum(r.closedAt)}</span>}
                </span>
                <span className="lasten__bedrag cijfers">
                  {bedrag === null ? <span className="zwak-tekst">Invullen</span> : rond(bedrag)}
                  {r.current && <small>{formatDatum(r.current.date)}</small>}
                </span>
                <ChevronRightIcon aria-hidden className="rij__pijl" />
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// Eén rekening, belegging, bezit of schuld
export function Rekening() {
  const { id } = useParams()
  const { data, laden, traag, fout, herlaad, gewijzigd, meldingen } = useVermogen()
  const rekening = data?.accounts.find((r) => r._id === id)
  if (!rekening) {
    if (data && !laden) return <Navigate to="/financien/vermogen" replace />
    return <><FinKop titel="Rekening" terug={['/financien/vermogen', 'Vermogen']} />{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} />}</>
  }
  const [groep, label] = GROEPEN.find(([g]) => g === REKENING_SOORTEN[rekening.type].groep)
  return (
    <>
      <RekeningPaneel key={id} rekening={rekening} rekeningen={data.accounts} terug={[groepAdres(groep), label]} onGewijzigd={gewijzigd} />
      {meldingen}
    </>
  )
}

export default Vermogen
