import { useState } from 'react'
import { Link } from 'react-router'
import { PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { createBoeking, deleteBedrijf, deleteBoeking } from './api'
import { ZZP_VORM } from '../aangifte/regels'
import { useDelen } from '../../hooks/useDelen'
import { formatDatum } from '../../utils/datum'
import { euro } from '../../utils/geld'
import { bedragInJaar } from './regels'
import DetailPagina from '../../ui/DetailPagina'
import { GrootBedrag } from '../../ui/FinTegel'
import Gegevens from '../../ui/Gegevens'
import JaarKeuze from '../../ui/JaarKeuze'
import VerwijderSheet from '../../ui/VerwijderSheet'
import { BedrijfSheet, BoekingSheet } from './ZzpSheets'
import '../../ui/Formulier.css'
import '../../ui/ContractPaneel.css'
import '../../ui/Financien.css'

// Eén eigen onderneming (ZZP): de winst van het gekozen jaar, en alle ontvangsten en kosten van dat jaar.
// Props: bedrijf, jaar, jaren, onKiesJaar(jaar), onGewijzigd(tekst?), terug: [adres, naam]
function ZzpPaneel({ bedrijf, jaar, jaren, onKiesJaar, onGewijzigd, terug }) {
  const [sheet, setSheet] = useState(null) // null | 'bedrijf' | { soort, boeking? }
  const [weg, setWeg] = useState(false) // het venster "Verwijderen?"
  const [fout, setFout] = useState(null)
  const delen = useDelen('businesses', bedrijf, { onGewijzigd, onFout: setFout })
  const { revenue, costs, profit } = bedrijf.year
  const boekingen = bedrijf.entries.filter((b) => bedragInJaar(b, jaar))
  const gegevens = [
    ['In de aangifte', ZZP_VORM[bedrijf.form].label],
    ['KvK-nummer', bedrijf.kvk],
    ['Btw', bedrijf.kor ? 'Geen (KOR)' : 'Aangifte per kwartaal'],
    ['Gedeeld', delen.tekst],
    ['Notities', bedrijf.notes],
  ]

  // Eén boeking is zo weer teruggezet, dus zonder vraag en met "Ongedaan maken"
  async function verwijderBoeking({ id, kind, amount, date, description }, naam) {
    setFout(null)
    try {
      await deleteBoeking(bedrijf._id, id)
      onGewijzigd(`${naam} verwijderd`, async () => {
        await createBoeking(bedrijf._id, { kind, amount, date, description })
        onGewijzigd(`${naam} teruggezet`)
      })
    } catch (err) {
      setFout(err.message)
    }
  }

  return (
    <>
      <DetailPagina
        titel={bedrijf.name}
        terug={terug}
        onBewerk={() => setSheet('bedrijf')}
        acties={() => [delen.actie, delen.vanMij && { label: 'Verwijderen…', icoon: TrashIcon, onKies: () => setWeg(true) }]}
      >
        {({ sluit }) => (
          <div className="contract">
            <GrootBedrag bedrag={euro(Math.abs(profit), { rond: profit % 100 === 0 })}>
              {profit < 0 ? 'verlies' : 'winst'} in {jaar}
              {costs > 0 && `: ${euro(revenue, { rond: true })} ontvangen, ${euro(costs, { rond: true })} kosten`}
            </GrootBedrag>
            <div className="contract__acties">
              <button type="button" className="btn btn--primair" onClick={() => setSheet({ soort: 'revenue' })}>
                <PlusIcon aria-hidden />
                Ontvangst
              </button>
              <button type="button" className="btn" onClick={() => setSheet({ soort: 'cost' })}>
                <PlusIcon aria-hidden />
                Kosten
              </button>
            </div>

            <div className="kolommen">
              <div className="kolommen__hoofd">
                <section aria-labelledby="kop-boekingen">
                  <div className="contract__kop">
                    <h3 id="kop-boekingen">Ontvangsten en kosten</h3>
                    <JaarKeuze jaren={jaren} jaar={jaar} onKies={onKiesJaar} />
                  </div>
                  {boekingen.length === 0 ? (
                    <p className="loon__leeg">Nog niets in {jaar}. Komt er geld binnen, zet het er dan bij.</p>
                  ) : (
                    <ul className="loon__lijst">
                      {boekingen.map((b) => {
                        const naam = b.description || (b.kind === 'revenue' ? 'Ontvangst' : 'Kosten')
                        return (
                          <li key={b.id}>
                            <button type="button" className="vermogen__jaar" onClick={() => setSheet({ soort: b.kind, boeking: b })}>
                              <span className="loon__regel">
                                <strong>{naam}</strong>
                                <span>{formatDatum(b.date)}</span>
                              </span>
                              <span className="cijfers">{euro(b.kind === 'cost' ? -b.amount : b.amount)}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn--stil btn--icoon"
                              aria-label={`${naam} van ${formatDatum(b.date)} verwijderen`}
                              onClick={() => verwijderBoeking(b, naam)}
                            >
                              <XMarkIcon aria-hidden />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {delen.vanMij && boekingen.length > 0 && jaar <= new Date().getFullYear() && (
                    <p className="loon__jaaropgave">
                      Deze cijfers staan ook bij <Link to={`/financien/aangifte?jaar=${jaar}&deel=inkomen`}>Aangifte</Link>.
                    </p>
                  )}
                </section>

              </div>
              <div className="kolommen__zij"><Gegevens rijen={gegevens} /></div>
            </div>
            {fout && <p className="formfout" role="alert">{fout}</p>}

            {weg && (
              <VerwijderSheet
                titel="ZZP verwijderen?"
                actie={() => deleteBedrijf(bedrijf._id)}
                onVerwijderd={() => sluit(`${bedrijf.name} verwijderd`)}
                onSluit={() => setWeg(false)}
              >
                <strong>{bedrijf.name}</strong> verdwijnt definitief, met alle ontvangsten en kosten van alle jaren.
              </VerwijderSheet>
            )}
          </div>
        )}
      </DetailPagina>

      {sheet === 'bedrijf' && <BedrijfSheet bedrijf={bedrijf} onOpgeslagen={(_, tekst) => onGewijzigd(tekst)} onSluit={() => setSheet(null)} />}
      {sheet?.soort && (
        <BoekingSheet bedrijf={bedrijf} soort={sheet.soort} boeking={sheet.boeking} jaar={jaar} onOpgeslagen={onGewijzigd} onSluit={() => setSheet(null)} />
      )}
    </>
  )
}

export default ZzpPaneel
