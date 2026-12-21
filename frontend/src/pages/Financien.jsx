import { useContext, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BriefcaseIcon, PlusIcon } from '@heroicons/react/24/outline'
import { getInkomen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { dagenTot, euro } from '../utils/geld'
import { formatDatum } from '../utils/datum'
import { betaaldIn, loonTekst } from '../utils/loon'
import FinancienTabs from '../ui/FinancienTabs'
import Info from '../ui/Info'
import JaarKeuze from '../ui/JaarKeuze'
import Kop from '../ui/Kop'
import LoondienstPaneel from '../ui/LoondienstPaneel'
import LoondienstSheet from '../ui/LoondienstSheet'
import LoonOpbouw from '../ui/LoonOpbouw'
import Melding from '../ui/Melding'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './VasteLasten.css' // tegels, rijen en het welkomstvak delen we met Vaste lasten
import '../ui/Financien.css'

// Financiën: de plek waar je instelt wat je hebt. Per deel een tab; Aangifte (per belastingjaar
// de stukken en cijfers) is een eigen pagina: pages/Belasting.jsx.
function Financien({ deel }) {
  return (
    <>
      <Kop titel="Financiën" />
      <FinancienTabs />
      {deel === 'inkomen' && <Inkomen />}
      {deel === 'box2' && (
        <section className="lasten__welkom">
          <h2>Box 2 komt binnenkort</h2>
          <p>Voor als je 5% of meer van de aandelen in een bv hebt.</p>
        </section>
      )}
      {deel === 'vermogen' && (
        <section className="lasten__welkom">
          <h2>Vermogen komt hierna</h2>
          <p>Hier komen je rekeningen, beleggingen en schulden bij elkaar. Tot die tijd vul je de cijfers voor box 3 per jaar in bij Aangifte.</p>
          <Link className="btn" to="/financien/aangifte?deel=box3">Naar box 3 in Aangifte</Link>
        </section>
      )}
    </>
  )
}

// Inkomen (box 1): je loondienst(en) en wat die in een jaar opleveren.
function Inkomen() {
  const { versie } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const [params, setParams] = useSearchParams()
  const ditJaar = new Date().getFullYear()
  const jaren = [ditJaar + 1, ditJaar, ditJaar - 1]
  const jaar = jaren.includes(Number(params.get('jaar'))) ? Number(params.get('jaar')) : ditJaar
  const [paneelId, setPaneelId] = useState(null)
  const [nieuw, setNieuw] = useState(false)

  const { data, traag, fout, herlaad } = useApi(() => getInkomen(jaar), `${versie}-${jaar}`, { bewaar: `inkomen:${jaar}` })

  function gewijzigd(tekst) {
    herlaad()
    if (tekst) toon({ tekst })
  }

  const formulier = nieuw && <LoondienstSheet onOpgeslagen={(_, tekst) => gewijzigd(tekst)} onSluit={() => setNieuw(false)} />

  if (fout && !data) return <LijstFout melding={fout} opnieuw={herlaad} />
  if (!data) return traag && <LijstLaden rijen={3} />

  const paneelBaan = data.jobs.find((b) => b._id === paneelId)
  const verder = (
    <p className="inkomen__uitleg">
      ZZP-cijfers, je woning en aftrekposten staan bij <Link to={`/financien/aangifte?jaar=${Math.min(jaar, ditJaar)}`}>Aangifte</Link>.
    </p>
  )

  return (
    <>
      {data.jobs.length === 0 ? (
        <>
          <section className="lasten__welkom">
            <BriefcaseIcon aria-hidden />
            <h2>Wat verdien je dit jaar?</h2>
            <p>Voeg je arbeidscontract toe. Je ziet dan je verwachte jaarloon en hoeveel vakantiegeld je krijgt.</p>
            <button type="button" className="btn btn--primair btn--groot" onClick={() => setNieuw(true)}>
              <PlusIcon aria-hidden />
              Loondienst toevoegen
            </button>
          </section>
          <div className="inkomen__toevoegen">{verder}</div>
        </>
      ) : (
        <>
          <JaarKeuze jaren={jaren} jaar={jaar} onKies={(j) => setParams({ jaar: j }, { replace: true })} uitleg="Verwacht, op basis van je contracten" />
          <section className="lasten__tegels" aria-label={`Verwacht in ${jaar}`}>
            <div className="lasten__tegel">
              <span>Bruto in {jaar}</span>
              <strong className="cijfers">{euro(data.total.gross, { rond: true })}</strong>
              {data.net && <span className="cijfers">± {euro(data.net.year, { rond: true })} netto</span>}
            </div>
            <div className="lasten__tegel">
              <span>
                Vakantiegeld{' '}
                <Info>
                  Over de 12 maanden vóór de uitbetaling. Je werkgever kan een iets andere periode gebruiken.
                  Netto is een schatting: de definitieve belasting volgt uit je aangifte.
                </Info>
              </span>
              <strong className="cijfers">{euro(data.total.holiday, { rond: true })}</strong>
              {data.net && data.total.holiday > 0 && <span className="cijfers">± {euro(data.net.holiday, { rond: true })} netto</span>}
            </div>
          </section>

          <div className="lijst">
            {data.jobs.map((b, i) => <BaanRij key={b._id} baan={b} index={i} jaar={jaar} onOpen={() => setPaneelId(b._id)} />)}
          </div>
          <button type="button" className="btn btn--stil inkomen__toevoegen" onClick={() => setNieuw(true)}>
            <PlusIcon aria-hidden />
            Loondienst toevoegen
          </button>

          {data.total.gross > 0 && (
            <>
              <h2 className="inkomen__kop">Opbouw van {jaar}</h2>
              <LoonOpbouw
                totaal={data.total}
                vakantie={data.jobs.length === 1 ? betaaldIn(data.jobs[0].year.months, 'holiday') : null}
                net={data.net}
              />
            </>
          )}
          <div className="inkomen__toevoegen">{verder}</div>
        </>
      )}

      {paneelBaan && <LoondienstPaneel key={paneelBaan._id} baan={paneelBaan} jaar={jaar} onGewijzigd={gewijzigd} onSluit={() => setPaneelId(null)} />}
      {formulier}
      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

function BaanRij({ baan, index, jaar, onOpen }) {
  const nu = baan.terms.find((t) => t.id === baan.currentTermId)
  const volgend = baan.terms.find((t) => dagenTot(t.since) > 0)
  const weg = baan.endDate && dagenTot(baan.endDate) < 0
  const meta = weg
    ? `Uit dienst sinds ${formatDatum(baan.endDate)}`
    : volgend && volgend !== nu
      ? `${euro(nu.salary, { rond: true })}, vanaf ${formatDatum(volgend.since)} ${euro(volgend.salary, { rond: true })}`
      : loonTekst(nu)
  return (
    <div className="rij-wrap" style={{ '--i': index }}>
      <div className="rij-clip">
        <div className="rij lasten__rij">
          <span className="rij__hoofd">
            <button type="button" className="rij__titel rij__knop rij__link" onClick={onOpen}>{baan.employer}</button>
            <span className="rij__meta cijfers">{meta}</span>
          </span>
          <span className="lasten__bedrag cijfers">
            {euro(baan.year.gross, { rond: true })}
            <small>bruto in {jaar}</small>
          </span>
        </div>
      </div>
    </div>
  )
}

export default Financien
