import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowsPointingInIcon, ChevronRightIcon, PencilSquareIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { deleteRekening, deleteStand, getPosten, voegRekeningSamen, zetStand } from '../api'
import { formatDatum, naarInputDatum, vandaagInput, vanInputDatum } from '../utils/datum'
import { euro } from '../utils/geld'
import { bedragUitForm, nieuwsteEerst, REKENING_SOORTEN } from '../utils/vermogen'
import GeldVeld from './GeldVeld'
import KleinFormulier from './KleinFormulier'
import PostSheet from './PostSheet'
import RekeningSheet from './RekeningSheet'
import DetailPagina from './DetailPagina'
import VerwijderSheet from './VerwijderSheet'
import './Formulier.css'
import './ContractPaneel.css'
import './Financien.css'

// Eén rekening, belegging, bezit of schuld: de stand van nu, per jaar de cijfers voor de aangifte
// (tik op een jaar om rente, dividend en documenten in te vullen) en de tussentijdse standen.
// Props: rekening, rekeningen (om mee samen te voegen), onGewijzigd(tekst?), terug: [adres, naam]
function RekeningPaneel({ rekening, rekeningen, onGewijzigd, terug }) {
  const navigate = useNavigate()
  const [sheet, setSheet] = useState(null) // null | 'stand' | 'bewerk' | 'samen' | { post }
  const [weg, setWeg] = useState(false) // het venster "Verwijderen?"
  const [fout, setFout] = useState(null)
  const soort = REKENING_SOORTEN[rekening.type]
  const kandidaten = rekeningen.filter((r) => r._id !== rekening._id && r.box3 === rekening.box3 && REKENING_SOORTEN[r.type].groep === soort.groep)
  const contracten = rekening.contractCount
  const gegevens = [
    [soort.van ?? 'Van', rekening.provider],
    ['Nummer', rekening.number ?? (rekening.last4 && `•••• ${rekening.last4}`)],
    ['Vaste lasten', contracten > 0 && `${contracten} ${contracten === 1 ? 'contract' : 'contracten'} van deze rekening`],
    [soort.einde, rekening.closedAt && formatDatum(rekening.closedAt)],
    ['Notities', rekening.notes],
  ].filter(([, waarde]) => waarde)

  async function doe(actie, tekst) {
    setFout(null)
    try {
      await actie()
      if (tekst) onGewijzigd(tekst)
    } catch (err) {
      setFout(err.message)
    }
  }

  const openJaar = (j) =>
    doe(async () => {
      const post = (await getPosten(j.year)).find((p) => p._id === j.itemId)
      if (!post) throw new Error('Deze post staat niet meer bij Aangifte')
      setSheet({ post })
    })

  // Eén stand is zo weer teruggezet, dus zonder vraag en met "Ongedaan maken"
  const verwijderStand = (s) =>
    doe(async () => {
      await deleteStand(rekening._id, naarInputDatum(s.date))
      onGewijzigd('Stand verwijderd', async () => {
        await zetStand(rekening._id, { amount: s.amount, date: s.date })
        onGewijzigd('Stand teruggezet')
      })
    })

  return (
    <>
      <DetailPagina titel={rekening.name} terug={terug}>
        {({ sluit }) => (
          <div className="contract">
            <section className="contract__bedrag">
              <span className="contract__bedrag-groot serif cijfers">{rekening.current ? euro(rekening.current.amount) : '–'}</span>
              <span className="contract__bedrag-per">{soort.label.toLowerCase()}</span>
              <span className="contract__bedrag-maand">
                {rekening.current ? `Stand van ${formatDatum(rekening.current.date)}` : 'Nog geen stand ingevuld'}
              </span>
            </section>
            <button type="button" className="btn btn--primair" onClick={() => setSheet('stand')}>Stand bijwerken</button>

            {rekening.years.length > 0 && (
              <section aria-labelledby="kop-jaren">
                <h3 id="kop-jaren" className="contract__kop">Voor de aangifte</h3>
                <ul className="loon__lijst">
                  {rekening.years.map((j) => (
                    <li key={j.itemId}>
                      <button type="button" className="vermogen__jaar" onClick={() => openJaar(j)}>
                        <span className="loon__regel">
                          <strong>{j.year}</strong>
                          <span>
                            {[j.end != null && `31 dec: ${euro(j.end)}`, j.documents > 0 && `${j.documents} ${j.documents === 1 ? 'document' : 'documenten'}`]
                              .filter(Boolean).join(' · ') || 'Rente, dividend en jaaroverzicht'}
                          </span>
                        </span>
                        <span className="rij__bedrag cijfers">
                          {j.start != null ? euro(j.start) : 'Invullen'}
                          <small>op 1 januari</small>
                        </span>
                        <ChevronRightIcon aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {rekening.balances.length > 0 && (
              <section aria-labelledby="kop-standen">
                <h3 id="kop-standen" className="contract__kop">{rekening.years.length ? 'Tussentijdse standen' : 'Standen'}</h3>
                <ul className="loon__lijst">
                  {nieuwsteEerst(rekening.balances).map((s) => (
                    <li key={s.date}>
                      <span className="loon__regel">{formatDatum(s.date)}</span>
                      <span className="cijfers">{euro(s.amount)}</span>
                      <button
                        type="button"
                        className="btn btn--stil btn--icoon"
                        aria-label={`Stand van ${formatDatum(s.date)} verwijderen`}
                        onClick={() => verwijderStand(s)}
                      >
                        <XMarkIcon aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {gegevens.length > 0 && (
              <dl className="contract__gegevens">
                {gegevens.map(([label, waarde]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{waarde}</dd>
                  </div>
                ))}
              </dl>
            )}
            {fout && <p className="formfout" role="alert">{fout}</p>}

            <div className="contract__acties">
              <button type="button" className="btn" onClick={() => setSheet('bewerk')}>
                <PencilSquareIcon aria-hidden />
                Bewerken
              </button>
              {kandidaten.length > 0 && (
                <button type="button" className="btn btn--stil" onClick={() => setSheet('samen')}>
                  <ArrowsPointingInIcon aria-hidden />
                  Samenvoegen
                </button>
              )}
              <button type="button" className="btn btn--weg" onClick={() => setWeg(true)}>
                <TrashIcon aria-hidden />
                Verwijderen
              </button>
            </div>
            {weg && (
              <VerwijderSheet
                titel={`${soort.label} verwijderen?`}
                actie={() => deleteRekening(rekening._id)}
                onVerwijderd={() => sluit(`${rekening.name} verwijderd`)}
                onSluit={() => setWeg(false)}
                tip="Heb je hem niet meer, vul dan liever bij Bewerken een einddatum in."
              >
                <strong>{rekening.name}</strong> verdwijnt definitief
                {rekening.box3 && rekening.years.length > 0 && ', met de cijfers bij Aangifte'}.
                {contracten > 0 && ' De contracten blijven bestaan, maar zonder rekening.'}
              </VerwijderSheet>
            )}
          </div>
        )}
      </DetailPagina>

      {sheet === 'stand' && <StandSheet rekening={rekening} onOpgeslagen={onGewijzigd} onSluit={() => setSheet(null)} />}
      {sheet === 'bewerk' && <RekeningSheet rekening={rekening} onOpgeslagen={onGewijzigd} onSluit={() => setSheet(null)} />}
      {sheet === 'samen' && (
        <SamenvoegenSheet
          rekening={rekening}
          kandidaten={kandidaten}
          onOpgeslagen={(doel) => {
            onGewijzigd(`Samengevoegd met ${doel.name}`)
            navigate(`/financien/rekening/${doel._id}`, { replace: true })
          }}
          onSluit={() => setSheet(null)}
        />
      )}
      {sheet?.post && (
        <PostSheet
          post={sheet.post}
          jaar={sheet.post.year}
          jaren={[sheet.post.year]}
          onOpgeslagen={() => onGewijzigd('Opgeslagen')}
          onSluit={() => setSheet(null)}
        />
      )}
    </>
  )
}

const ANDERE_DATUM = 'anders'

function StandSheet({ rekening, onOpgeslagen, onSluit }) {
  const jaar = new Date().getFullYear()
  const vandaag = vandaagInput()
  const [bedrag, setBedrag] = useState('')
  const [keuze, setKeuze] = useState(vandaag)
  const [datum, setDatum] = useState(vandaag)

  async function bewaar() {
    const amount = bedragUitForm(bedrag, 'Stand')
    if (amount === null) throw new Error('Vul een bedrag in.')
    await zetStand(rekening._id, { amount, date: vanInputDatum(keuze === ANDERE_DATUM ? datum : keuze) })
    onOpgeslagen('Stand bijgewerkt')
  }

  return (
    <KleinFormulier titel="Stand bijwerken" bewaar={bewaar} onSluit={onSluit}>
      <div className="velden__rij">
        <GeldVeld label="Stand" waarde={bedrag} onChange={setBedrag} required />
        <label className="veld">
          <span className="veld__label">Op</span>
          <select className="invoer" value={keuze} onChange={(e) => setKeuze(e.target.value)}>
            <option value={vandaag}>Vandaag</option>
            <option value={`${jaar}-01-01`}>1 januari {jaar}</option>
            <option value={`${jaar - 1}-01-01`}>1 januari {jaar - 1}</option>
            <option value={ANDERE_DATUM}>Andere datum</option>
          </select>
        </label>
      </div>
      {keuze === ANDERE_DATUM && (
        <label className="veld">
          <span className="veld__label">Datum</span>
          <input className="invoer" type="date" value={datum} max={vandaag} onChange={(e) => setDatum(e.target.value)} required />
        </label>
      )}
    </KleinFormulier>
  )
}

function SamenvoegenSheet({ rekening, kandidaten, onOpgeslagen, onSluit }) {
  const [doel, setDoel] = useState(kandidaten[0]._id)

  async function bewaar() {
    const in_ = await voegRekeningSamen(rekening._id, doel)
    onOpgeslagen(in_)
  }

  return (
    <KleinFormulier titel="Samenvoegen" bewaar={bewaar} onSluit={onSluit} knop="Samenvoegen">
      <p className="gedempt-tekst">Staat deze rekening er twee keer? {rekening.name} gaat dan op in de andere, met de standen, contracten en cijfers voor de aangifte.</p>
      <label className="veld">
        <span className="veld__label">Samenvoegen met</span>
        <select className="invoer" value={doel} onChange={(e) => setDoel(e.target.value)}>
          {kandidaten.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
        </select>
      </label>
    </KleinFormulier>
  )
}

export default RekeningPaneel
