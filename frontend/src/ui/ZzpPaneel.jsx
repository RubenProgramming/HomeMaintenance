import { useState } from 'react'
import { Link } from 'react-router'
import { PencilSquareIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { createBoeking, deleteBedrijf, deleteBoeking } from '../api'
import { ZZP_VORM } from '../utils/belasting'
import { formatDatum } from '../utils/datum'
import { euro } from '../utils/geld'
import { bedragInJaar } from '../utils/loon'
import DetailPagina from './DetailPagina'
import JaarKeuze from './JaarKeuze'
import VerwijderSheet from './VerwijderSheet'
import { BedrijfSheet, BoekingSheet } from './ZzpSheets'
import './Formulier.css'
import './ContractPaneel.css'
import './Financien.css'

// Eén eigen onderneming (ZZP): de winst van het gekozen jaar, en alle ontvangsten en kosten van dat jaar.
// Props: bedrijf, jaar, jaren, onKiesJaar(jaar), onGewijzigd(tekst?), terug: [adres, naam]
function ZzpPaneel({ bedrijf, jaar, jaren, onKiesJaar, onGewijzigd, terug }) {
  const [sheet, setSheet] = useState(null) // null | 'bedrijf' | { soort, boeking? }
  const [weg, setWeg] = useState(false) // het venster "Verwijderen?"
  const [fout, setFout] = useState(null)
  const { revenue, costs, profit } = bedrijf.year
  const boekingen = bedrijf.entries.filter((b) => bedragInJaar(b, jaar))
  const gegevens = [
    ['In de aangifte', ZZP_VORM[bedrijf.form].label],
    ['KvK-nummer', bedrijf.kvk],
    ['Btw', bedrijf.kor ? 'Geen (KOR)' : 'Aangifte per kwartaal'],
    ['Notities', bedrijf.notes],
  ].filter(([, waarde]) => waarde)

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
      <DetailPagina titel={bedrijf.name} terug={terug}>
        {({ sluit }) => (
          <div className="contract">
            <JaarKeuze jaren={jaren} jaar={jaar} onKies={onKiesJaar} />
            <section className="contract__bedrag">
              <span className="contract__bedrag-groot serif cijfers">{euro(Math.abs(profit))}</span>
              <span className="contract__bedrag-per">{profit < 0 ? 'verlies' : 'winst'} in {jaar}</span>
              {costs > 0 && <span className="contract__bedrag-maand cijfers">{euro(revenue)} ontvangen, {euro(costs)} kosten</span>}
            </section>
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

            <section aria-labelledby="kop-boekingen">
              <h3 id="kop-boekingen" className="contract__kop">Ontvangsten en kosten</h3>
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
              {boekingen.length > 0 && jaar <= new Date().getFullYear() && (
                <p className="loon__jaaropgave">
                  Deze cijfers staan ook bij <Link to={`/financien/aangifte?jaar=${jaar}&deel=inkomen`}>Aangifte</Link>.
                </p>
              )}
            </section>

            <dl className="contract__gegevens">
              {gegevens.map(([label, waarde]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{waarde}</dd>
                </div>
              ))}
            </dl>
            {fout && <p className="formfout" role="alert">{fout}</p>}

            <div className="contract__acties">
              <button type="button" className="btn" onClick={() => setSheet('bedrijf')}>
                <PencilSquareIcon aria-hidden />
                Bewerken
              </button>
              <button
                type="button"
                className="btn btn--weg"
                onClick={() => setWeg(true)}
              >
                <TrashIcon aria-hidden />
                Verwijderen
              </button>
            </div>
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
