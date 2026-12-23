import { useContext, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { BuildingLibraryIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline'
import { getVermogen } from './api'
import { useApi } from '../../hooks/useApi'
import { useHeeftLabel } from '../../hooks/useDelen'
import { useMelding } from '../../hooks/useMelding'
import { formatDatum } from '../../utils/datum'
import { euro } from '../../utils/geld'
import { bijdrage, GROEPEN, isDicht, oudeStanden, REKENING_SOORTEN, vermogenGroepen, verschilDitJaar } from './regels'
import { AppContext } from '../../ui/appContext'
import FinKop from '../../ui/FinKop'
import { GrootBedrag } from '../../ui/FinTegel'
import Info from '../../ui/Info'
import { LijstFout, LijstLaden, LijstLeeg } from '../../ui/LijstStatus'
import MeerDetails from '../../ui/MeerDetails'
import Melding from '../../ui/Melding'
import VanWie from '../../ui/VanWie'
import RekeningPaneel from './RekeningPaneel'
import Rij from '../../ui/Rij'
import RekeningSheet from './RekeningSheet'
import '../../ui/Lijst.css'
import '../../ui/Formulier.css' // de uitklapper (MeerDetails)
import '../../ui/Welkom.css'
import '../../ui/Financien.css'

// Drie pagina's, van groot naar klein: Vermogen (rij per groep), een groep (lijst), één rekening.
// Ze delen dezelfde gegevens, dus doorklikken gaat zonder laden.
// Wat in box 3 hoort staat vanzelf ook bij Aangifte (zelfde cijfers, zie backend/modules/vermogen/regels.py).

const AANTAL = {
  bank: 'rekeningen',
  beleggingen: 'rekeningen',
  pensioen: 'rekeningen',
  huis: 'woningen',
  bezit: 'bezittingen',
  schulden: 'schulden',
}
const rond = (centen) => (centen === null ? '–' : euro(centen, { rond: true }))
const groepAdres = (id) => `/financien/vermogen/${id}`

function useVermogen() {
  const { versie } = useContext(AppContext)
  const { melding, toon, sluit, ongedaan } = useMelding()
  const api = useApi(getVermogen, versie, { bewaar: 'vermogen' })
  function gewijzigd(tekst, ongedaan) {
    api.herlaad()
    if (tekst) toon({ tekst, ongedaan })
  }
  return { ...api, gewijzigd, meldingen: <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} /> }
}

function Vermogen() {
  const { data, traag, fout, herlaad, gewijzigd, meldingen } = useVermogen()
  const [nieuw, setNieuw] = useState(false)

  const kop = <FinKop titel="Vermogen" terug={['/financien', 'Mijn financiën']} toevoegen={{ label: 'Toevoegen aan vermogen', onKies: () => setNieuw(true) }} />
  const onder = <>{nieuw && <RekeningSheet onOpgeslagen={gewijzigd} onSluit={() => setNieuw(false)} />}{meldingen}</>
  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={4} bedrag />}{onder}</>

  if (data.accounts.length === 0) {
    return (
      <>
        {kop}
        <section className="welkom">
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
        {verschil === null ? 'na aftrek van schulden' : `${euro(verschil, { rond: true, plus: true })} sinds 1 januari`}
      </GrootBedrag>
      {mist.length > 0 && <p className="vermogen__mist">Nog zonder stand, dus niet meegeteld: {mist.join(', ')}.</p>}
      {oud && (
        <Link to={`/financien/rekening/${oud._id}`} className="fin-letop">
          <span>De stand van {oud.name} is van {formatDatum(oud.current.date)}</span>
          <ChevronRightIcon aria-hidden />
        </Link>
      )}

      <div className="kolommen">
        <div className="lijst">
          {vermogenGroepen(data.accounts).map((g, i) => {
            const [eerste, ...meer] = g.rekeningen
            return (
              <Rij
                key={g.id}
                index={i}
                naar={groepAdres(g.id)}
                titel={g.label}
                meta={meer.length ? `${g.rekeningen.length} ${AANTAL[g.id]}` : eerste.name}
                bedrag={rond(g.totaal)}
              />
            )
          })}
        </div>

        {data.history.length > 0 && (
          <div className="kolommen__zij">
            <h2 className="inkomen__kop">Per jaar</h2>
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
          </div>
        )}
        {dicht.length > 0 && (
          <div className="fin-uitklap">
            <MeerDetails titel="Niet meer actief" samenvatting={String(dicht.length)}>
              <Rekeningen rekeningen={dicht} />
            </MeerDetails>
          </div>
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
        fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} bedrag />
      ) : groep ? (
        <>
          <GrootBedrag bedrag={rond(groep.totaal)}>{groep.rekeningen.length > 1 ? 'samen' : null}</GrootBedrag>
          <Rekeningen rekeningen={groep.rekeningen} />
        </>
      ) : (
        <LijstLeeg
          titel="Hier staat nog niets"
          knop={<button type="button" className="btn" onClick={() => setNieuw(true)}><PlusIcon aria-hidden />Toevoegen</button>}
        />
      )}
      {nieuw && <RekeningSheet soort={soort} onOpgeslagen={gewijzigd} onSluit={() => setNieuw(false)} />}
      {meldingen}
    </>
  )
}

function Rekeningen({ rekeningen }) {
  const heeftLabel = useHeeftLabel()
  return (
    <div className="lijst">
      {rekeningen.map((r, i) => {
        const bedrag = bijdrage(r)
        return (
          <Rij
            key={r._id}
            index={i}
            naar={`/financien/rekening/${r._id}`}
            titel={r.name}
            meta={r.closedAt && `Tot ${formatDatum(r.closedAt)}`}
            labels={heeftLabel(r) && <VanWie ding={r} />}
            bedrag={bedrag === null ? <span className="zwak-tekst">Invullen</span> : rond(bedrag)}
            klein={r.current && formatDatum(r.current.date)}
          />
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
    return <><FinKop titel="Rekening" terug={['/financien/vermogen', 'Vermogen']} />{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} bedrag />}</>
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
