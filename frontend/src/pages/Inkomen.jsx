import { useContext, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { BriefcaseIcon, ChevronRightIcon, PlusIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import { getInkomen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { dagenTot, euro } from '../utils/geld'
import { formatDatum } from '../utils/datum'
import { betaaldIn, LOON_PER, zzpJaren, zzpWinstSamen } from '../utils/loon'
import FinKop from '../ui/FinKop'
import { GrootBedrag } from '../ui/FinTegel'
import JaarKeuze from '../ui/JaarKeuze'
import LoondienstPaneel from '../ui/LoondienstPaneel'
import LoondienstSheet from '../ui/LoondienstSheet'
import LoonOpbouw from '../ui/LoonOpbouw'
import Melding from '../ui/Melding'
import ZzpPaneel from '../ui/ZzpPaneel'
import { BedrijfSheet } from '../ui/ZzpSheets'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './VasteLasten.css' // rijen en het welkomstvak delen we met Vaste lasten
import '../ui/Financien.css'

const rond = (centen) => euro(centen, { rond: true })

// Het gekozen jaar (in het adres) en de gegevens van dat jaar. elkJaar: ook oudere jaren (ZZP)
function useInkomen(elkJaar = false) {
  const { versie } = useContext(AppContext)
  const [params, setParams] = useSearchParams()
  const ditJaar = new Date().getFullYear()
  const jaren = [ditJaar + 1, ditJaar, ditJaar - 1]
  const gevraagd = Number(params.get('jaar'))
  const jaar = jaren.includes(gevraagd) || (elkJaar && gevraagd >= 2000 && gevraagd <= ditJaar) ? gevraagd : ditJaar
  const api = useApi(() => getInkomen(jaar), `${versie}-${jaar}`, { bewaar: `inkomen:${jaar}` })
  return { ...api, jaren, jaar, ditJaar, kiesJaar: (j) => setParams({ jaar: j }, { replace: true }) }
}

// Inkomen (box 1): wat er nu per maand binnenkomt, je loondienst(en) en eigen onderneming (ZZP), en hoe
// het jaar is opgebouwd. ZZP komt los binnen, dus dat telt niet mee in het bedrag per maand.
function Inkomen() {
  const { data, traag, fout, herlaad, jaren, jaar, ditJaar, kiesJaar } = useInkomen()
  const { melding, toon, sluit } = useMelding()
  const navigate = useNavigate()
  const [nieuw, setNieuw] = useState(null) // null | 'loon' | 'zzp'

  const kop = <FinKop titel="Inkomen" terug={['/financien', 'Mijn financiën']} toevoegen={{
    label: 'Inkomen toevoegen',
    keuzes: [
      { label: 'Loondienst', icoon: BriefcaseIcon, onKies: () => setNieuw('loon') },
      { label: 'ZZP', icoon: WrenchScrewdriverIcon, onKies: () => setNieuw('zzp') },
    ],
  }} />
  const onder = (
    <>
      {nieuw === 'loon' && (
        <LoondienstSheet
          onOpgeslagen={(_, tekst) => {
            herlaad()
            if (tekst) toon({ tekst })
          }}
          onSluit={() => setNieuw(null)}
        />
      )}
      {/* Meteen naar de onderneming: daar zet je de eerste ontvangst erbij */}
      {nieuw === 'zzp' && <BedrijfSheet onOpgeslagen={(b) => navigate(`/financien/inkomen/zzp/${b._id}`)} onSluit={() => setNieuw(null)} />}
      <Melding melding={melding} sluit={sluit} />
    </>
  )

  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={3} />}{onder}</>

  const bedrijven = data.businesses ?? []
  const winst = zzpWinstSamen(bedrijven)
  const { gross, net } = data.month ?? { gross: null, net: null } // zie Financien.jsx
  return (
    <>
      {kop}
      {data.jobs.length + bedrijven.length === 0 ? (
        <section className="lasten__welkom">
          <BriefcaseIcon aria-hidden />
          <h2>Wat verdien je dit jaar?</h2>
          <p>Voeg je arbeidscontract toe, dan zie je je verwachte jaarloon en vakantiegeld. Werk je voor jezelf, dan houd je bij ZZP bij wat er binnenkomt.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setNieuw('loon')}>
            <PlusIcon aria-hidden />
            Loondienst toevoegen
          </button>
          <button type="button" className="btn btn--groot" onClick={() => setNieuw('zzp')}>
            <PlusIcon aria-hidden />
            ZZP toevoegen
          </button>
        </section>
      ) : (
        <>
          {data.jobs.length > 0 ? (
            <GrootBedrag bedrag={rond(net ?? gross)}>
              {net === null ? 'bruto per maand' : `netto per maand, geschat uit ${rond(gross)} bruto`}
            </GrootBedrag>
          ) : (
            <GrootBedrag bedrag={rond(winst ?? 0)}>winst in {jaar}</GrootBedrag>
          )}
          <div className="lijst">
            {data.jobs.map((b, i) => <BaanRij key={b._id} baan={b} index={i} jaar={jaar} />)}
            {bedrijven.map((b, i) => <BedrijfRij key={b._id} bedrijf={b} index={data.jobs.length + i} jaar={jaar} ditJaar={ditJaar} />)}
          </div>
          <h2 className="inkomen__kop">Het hele jaar</h2>
          <JaarKeuze jaren={jaren} jaar={jaar} onKies={kiesJaar} uitleg={data.jobs.length > 0 ? 'Verwacht, op basis van je contracten' : null} />
          {data.total.gross > 0 ? (
            <LoonOpbouw
              totaal={data.total}
              vakantie={data.jobs.length === 1 ? betaaldIn(data.jobs[0].year.months, 'holiday') : null}
              net={data.net}
              winst={winst}
            />
          ) : winst !== null ? (
            <ZzpOpbouw bedrijven={bedrijven} winst={winst} />
          ) : (
            <p className="loon__leeg">Geen inkomen in {jaar}.</p>
          )}
        </>
      )}
      <p className="inkomen__uitleg inkomen__toevoegen">
        Je woning en aftrekposten staan bij <Link to={`/financien/aangifte?jaar=${Math.min(jaar, ditJaar)}`}>Aangifte</Link>.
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

function BedrijfRij({ bedrijf, index, jaar, ditJaar }) {
  const { profit } = bedrijf.year
  return (
    <div className="rij-wrap" style={{ '--i': index }}>
      <div className="rij-clip">
        <div className="rij lasten__rij">
          <span className="rij__hoofd">
            <Link to={`/financien/inkomen/zzp/${bedrijf._id}?jaar=${Math.min(jaar, ditJaar)}`} className="rij__titel rij__link">{bedrijf.name}</Link>
          </span>
          <span className="lasten__bedrag cijfers">
            {rond(Math.abs(profit))}
            <small>{profit < 0 ? 'verlies' : 'winst'} in {jaar}</small>
          </span>
          <ChevronRightIcon aria-hidden className="rij__pijl" />
        </div>
      </div>
    </div>
  )
}

// Het jaar als er alleen ZZP is: ontvangen, kosten en winst
function ZzpOpbouw({ bedrijven, winst }) {
  const som = (veld) => bedrijven.reduce((t, b) => t + b.year[veld], 0)
  return (
    <dl className="opbouw">
      <div><dt>Ontvangen</dt><dd className="cijfers">{euro(som('revenue'))}</dd></div>
      <div><dt>Kosten</dt><dd className="cijfers">{euro(som('costs'))}</dd></div>
      <div className="opbouw__totaal"><dt>{winst < 0 ? 'Verlies' : 'Winst'}</dt><dd className="cijfers">{euro(Math.abs(winst))}</dd></div>
    </dl>
  )
}

// Eén eigen onderneming (ZZP)
export function Zzp() {
  const { id } = useParams()
  const { data, laden, traag, fout, herlaad, jaar, ditJaar, kiesJaar } = useInkomen(true)
  const { melding, toon, sluit } = useMelding()
  const terug = [`/financien/inkomen?jaar=${jaar}`, 'Inkomen']
  const bedrijf = data?.businesses?.find((b) => b._id === id)

  if (!bedrijf) {
    if (data && !laden) return <Navigate to={terug[0]} replace />
    return <><FinKop titel="ZZP" terug={terug} />{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} />}</>
  }
  return (
    <>
      <ZzpPaneel
        bedrijf={bedrijf}
        jaar={jaar}
        jaren={[...new Set([jaar, ...zzpJaren(bedrijf, ditJaar)])].sort((a, b) => b - a)}
        onKiesJaar={kiesJaar}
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
