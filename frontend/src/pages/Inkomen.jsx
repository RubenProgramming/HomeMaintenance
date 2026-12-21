import { useContext, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { BriefcaseIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline'
import { getInkomen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { dagenTot, euro } from '../utils/geld'
import { formatDatum } from '../utils/datum'
import { betaaldIn, LOON_PER } from '../utils/loon'
import FinKop from '../ui/FinKop'
import { GrootBedrag } from '../ui/FinTegel'
import JaarKeuze from '../ui/JaarKeuze'
import LoondienstPaneel from '../ui/LoondienstPaneel'
import LoondienstSheet from '../ui/LoondienstSheet'
import LoonOpbouw from '../ui/LoonOpbouw'
import Melding from '../ui/Melding'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './VasteLasten.css' // rijen en het welkomstvak delen we met Vaste lasten
import '../ui/Financien.css'

const rond = (centen) => euro(centen, { rond: true })

// Het gekozen jaar (in het adres) en de gegevens van dat jaar
function useInkomen() {
  const { versie } = useContext(AppContext)
  const [params, setParams] = useSearchParams()
  const ditJaar = new Date().getFullYear()
  const jaren = [ditJaar + 1, ditJaar, ditJaar - 1]
  const jaar = jaren.includes(Number(params.get('jaar'))) ? Number(params.get('jaar')) : ditJaar
  const api = useApi(() => getInkomen(jaar), `${versie}-${jaar}`, { bewaar: `inkomen:${jaar}` })
  return { ...api, jaren, jaar, ditJaar, kiesJaar: (j) => setParams({ jaar: j }, { replace: true }) }
}

// Inkomen (box 1): wat er nu per maand binnenkomt, je loondienst(en), en hoe het jaar is opgebouwd.
function Inkomen() {
  const { data, traag, fout, herlaad, jaren, jaar, ditJaar, kiesJaar } = useInkomen()
  const { melding, toon, sluit } = useMelding()
  const [nieuw, setNieuw] = useState(false)

  const kop = <FinKop titel="Inkomen" terug={['/financien', 'Mijn financiën']} toevoegen={{ label: 'Loondienst toevoegen', onKies: () => setNieuw(true) }} />
  const onder = (
    <>
      {nieuw && (
        <LoondienstSheet
          onOpgeslagen={(_, tekst) => {
            herlaad()
            if (tekst) toon({ tekst })
          }}
          onSluit={() => setNieuw(false)}
        />
      )}
      <Melding melding={melding} sluit={sluit} />
    </>
  )

  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={3} />}{onder}</>

  const { gross, net } = data.month ?? { gross: null, net: null } // zie Financien.jsx
  return (
    <>
      {kop}
      {data.jobs.length === 0 ? (
        <section className="lasten__welkom">
          <BriefcaseIcon aria-hidden />
          <h2>Wat verdien je dit jaar?</h2>
          <p>Voeg je arbeidscontract toe. Je ziet dan je verwachte jaarloon en hoeveel vakantiegeld je krijgt.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setNieuw(true)}>
            <PlusIcon aria-hidden />
            Loondienst toevoegen
          </button>
        </section>
      ) : (
        <>
          <GrootBedrag bedrag={rond(net ?? gross)}>
            {net === null ? 'bruto per maand' : `netto per maand, geschat uit ${rond(gross)} bruto`}
          </GrootBedrag>
          <div className="lijst">
            {data.jobs.map((b, i) => <BaanRij key={b._id} baan={b} index={i} jaar={jaar} />)}
          </div>
          <h2 className="inkomen__kop">Het hele jaar</h2>
          <JaarKeuze jaren={jaren} jaar={jaar} onKies={kiesJaar} uitleg="Verwacht, op basis van je contracten" />
          {data.total.gross > 0 ? (
            <LoonOpbouw
              totaal={data.total}
              vakantie={data.jobs.length === 1 ? betaaldIn(data.jobs[0].year.months, 'holiday') : null}
              net={data.net}
            />
          ) : (
            <p className="loon__leeg">Geen loon in {jaar}.</p>
          )}
        </>
      )}
      <p className="inkomen__uitleg inkomen__toevoegen">
        ZZP-cijfers, je woning en aftrekposten staan bij <Link to={`/financien/aangifte?jaar=${Math.min(jaar, ditJaar)}`}>Aangifte</Link>.
      </p>
      {onder}
    </>
  )
}

function BaanRij({ baan, index, jaar }) {
  const nu = baan.terms.find((t) => t.id === baan.currentTermId)
  const volgend = baan.terms.find((t) => dagenTot(t.since) > 0)
  const weg = baan.endDate && dagenTot(baan.endDate) < 0
  const meta = weg
    ? `Uit dienst sinds ${formatDatum(baan.endDate)}`
    : volgend && volgend !== nu
      ? `Vanaf ${formatDatum(volgend.since)} ${rond(volgend.salary)}`
      : null
  return (
    <div className="rij-wrap" style={{ '--i': index }}>
      <div className="rij-clip">
        <div className="rij lasten__rij">
          <span className="rij__hoofd">
            <Link to={`/financien/inkomen/${baan._id}?jaar=${jaar}`} className="rij__titel rij__link">{baan.employer}</Link>
            {meta && <span className="rij__meta cijfers">{meta}</span>}
          </span>
          <span className="lasten__bedrag cijfers">
            {rond(nu.salary)}
            <small>bruto {LOON_PER[nu.per].label}</small>
          </span>
          <ChevronRightIcon aria-hidden className="rij__pijl" />
        </div>
      </div>
    </div>
  )
}

// Eén werkgever
export function Werkgever() {
  const { id } = useParams()
  const { data, laden, traag, fout, herlaad, jaar } = useInkomen()
  const { melding, toon, sluit } = useMelding()
  const terug = [`/financien/inkomen?jaar=${jaar}`, 'Inkomen']
  const baan = data?.jobs.find((b) => b._id === id)

  if (!baan) {
    if (data && !laden) return <Navigate to={terug[0]} replace />
    return <><FinKop titel="Werkgever" terug={terug} />{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} />}</>
  }
  return (
    <>
      <LoondienstPaneel
        baan={baan}
        jaar={jaar}
        terug={terug}
        onGewijzigd={(tekst) => {
          herlaad()
          if (tekst) toon({ tekst })
        }}
      />
      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

export default Inkomen
