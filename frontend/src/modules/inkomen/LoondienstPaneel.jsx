import { lazy, Suspense, useRef, useState } from 'react'
import { Link } from 'react-router'
import { DocumentArrowUpIcon, DocumentTextIcon, PencilSquareIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { addLoonDocument, deleteBaan, deleteLoonContract, getLoonDocumentPdf, updateBaan } from './api'
import { useDelen } from '../../hooks/useDelen'
import { dagenTot, euro, naarCenten } from '../../utils/geld'
import { formatDatum, naarInputDatum, vanInputDatum } from '../../utils/datum'
import { betaaldIn, loonTekst, LOON_PER, MAANDEN } from './regels'
import { GrootBedrag } from '../../ui/FinTegel'
import Gegevens from '../../ui/Gegevens'
import GeldVeld from '../../ui/GeldVeld'
import KleinFormulier from '../../ui/KleinFormulier'
import LoondienstSheet from './LoondienstSheet'
import LoonOpbouw from './LoonOpbouw'
import Popmenu from '../../ui/Popmenu'
import DetailPagina from '../../ui/DetailPagina'
import VerwijderSheet from '../../ui/VerwijderSheet'
import '../../ui/Formulier.css'
import '../../ui/ContractPaneel.css'
import '../../ui/Financien.css'

const PdfLezer = lazy(() => import('../../ui/PdfLezer'))
const MAX_MB = 30

// Eén werkgever: het loon van nu, de opbouw van het gekozen jaar, de contracten en de bonussen.
// Props: baan, jaar, onGewijzigd(tekst?), terug: [adres, naam]
function LoondienstPaneel({ baan, jaar, onGewijzigd, terug }) {
  const [sheet, setSheet] = useState(null) // null | 'contract' | 'bonus' | 'baan' | { contract }
  const [lezer, setLezer] = useState(null) // contract waarvan het document open is
  const [uploadVoor, setUploadVoor] = useState(null)
  const [weg, setWeg] = useState(null) // wat je wilt verwijderen (zie VerwijderSheet)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)
  const delen = useDelen('jobs', baan, { onGewijzigd, onFout: setFout })
  const nu = baan.terms.find((t) => t.id === baan.currentTermId)
  const bonussen = baan.bonuses.filter((b) => Number(b.date.slice(0, 4)) === jaar)
  const dagenTotEinde = dagenTot(baan.endDate)

  async function doe(actie, tekst) {
    setFout(null)
    try {
      await actie()
      if (tekst) onGewijzigd(tekst)
    } catch (err) {
      setFout(err.message)
    }
  }

  function kiesDocument(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) return setFout(`Dit bestand is groter dan ${MAX_MB} MB`)
    doe(() => addLoonDocument(baan._id, uploadVoor.id, f), 'Document bewaard')
  }

  // Een bonus is zo weer teruggezet, dus zonder vraag en met "Ongedaan maken"
  const verwijderBonus = (b) =>
    doe(async () => {
      const over = await updateBaan(baan._id, { bonuses: baan.bonuses.filter((x) => x !== b) })
      onGewijzigd('Bonus verwijderd', async () => {
        await updateBaan(baan._id, { bonuses: [...over.bonuses, b] })
        onGewijzigd('Bonus teruggezet')
      })
    })

  const acties = (t) => [
    t.document && { label: 'Document bekijken', icoon: DocumentTextIcon, onKies: () => setLezer(t) },
    {
      label: t.document ? 'Document vervangen' : 'Document toevoegen',
      icoon: DocumentArrowUpIcon,
      onKies: () => {
        setUploadVoor(t)
        kiezer.current?.click()
      },
    },
    { label: 'Bewerken', icoon: PencilSquareIcon, onKies: () => setSheet({ contract: t }) },
    baan.terms.length > 1 && {
      label: 'Verwijderen',
      icoon: TrashIcon,
      onKies: () => setWeg({ contract: t }),
    },
  ].filter(Boolean)

  return (
    <>
      <DetailPagina
        titel={baan.employer}
        terug={terug}
        onBewerk={() => setSheet('baan')}
        acties={() => [delen.actie, delen.vanMij && { label: 'Verwijderen…', icoon: TrashIcon, onKies: () => setWeg({ baan }) }]}
      >
        {({ sluit }) => (
          <div className="contract">
            <GrootBedrag bedrag={euro(nu.salary, { rond: nu.salary % 100 === 0 })}>
              bruto {LOON_PER[nu.per].label}, vanaf {formatDatum(nu.since)}
            </GrootBedrag>
            {baan.endDate && (
              <p className="contract__let-op contract__let-op--stil">
                {dagenTotEinde < 0 ? 'Uit dienst sinds' : 'Loopt tot en met'} {formatDatum(baan.endDate)}.
              </p>
            )}

            <div className="kolommen">
              <div className="kolommen__hoofd">
                <section aria-labelledby="kop-opbouw">
                  <h3 id="kop-opbouw" className="contract__kop">Verwacht in {jaar}</h3>
                  {baan.year.gross > 0
                    ? <LoonOpbouw totaal={baan.year} vakantie={betaaldIn(baan.year.months, 'holiday')} />
                    : <p className="loon__leeg">Geen loon in {jaar}.</p>}
                  {delen.vanMij && baan.actual != null && (
                    <p className="loon__jaaropgave">
                      Volgens je <Link to={`/financien/aangifte?jaar=${jaar}&deel=inkomen`}>jaaropgave</Link>: <strong className="cijfers">{euro(baan.actual)}</strong> fiscaal loon.
                    </p>
                  )}
                </section>

                <section aria-labelledby="kop-contracten">
                  <div className="contract__kop">
                    <h3 id="kop-contracten">Contracten</h3>
                    <button type="button" className="btn btn--stil" onClick={() => setSheet('contract')}>
                      <PlusIcon aria-hidden />
                      Nieuw contract
                    </button>
                  </div>
                  <input ref={kiezer} type="file" accept="application/pdf,.pdf" hidden onChange={kiesDocument} />
                  <ul className="loon__lijst">
                    {[...baan.terms].reverse().map((t) => (
                      <li key={t.id}>
                        <span className="loon__regel">
                          <strong className="cijfers">{loonTekst(t)}</strong>
                          <span>
                            vanaf {formatDatum(t.since)}
                            {t.until && ` t/m ${formatDatum(t.until)}`}
                            {t.document && ' · met document'}
                          </span>
                        </span>
                        <Popmenu label={`Acties voor het contract vanaf ${formatDatum(t.since)}`} items={acties(t)} />
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="kop-bonussen">
                  <div className="contract__kop">
                    <h3 id="kop-bonussen">Bonussen in {jaar}</h3>
                    <button type="button" className="btn btn--stil" onClick={() => setSheet('bonus')}>
                      <PlusIcon aria-hidden />
                      Bonus
                    </button>
                  </div>
                  {bonussen.length === 0 ? (
                    <p className="loon__leeg">Verwacht je een bonus? Zet hem erbij, dan telt hij mee.</p>
                  ) : (
                    <ul className="loon__lijst">
                      {bonussen.map((b, i) => (
                        <li key={`${b.date}-${b.name}-${i}`}>
                          <span className="loon__regel">
                            <strong>{b.name}</strong>
                            <span>in {MAANDEN[Number(b.date.slice(5, 7)) - 1]}</span>
                          </span>
                          <span className="cijfers">{euro(b.amount)}</span>
                          <button
                            type="button"
                            className="btn btn--stil btn--icoon"
                            aria-label={`${b.name} verwijderen`}
                            onClick={() => verwijderBonus(b)}
                          >
                            <XMarkIcon aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <div className="kolommen__zij">
                <Gegevens
                  rijen={[
                    ['Uren per week', nu.hours && String(nu.hours).replace('.', ',')],
                    ['In dienst sinds', baan.startDate && formatDatum(baan.startDate)],
                    ['Gedeeld', delen.tekst],
                    ['Notities', baan.notes],
                  ]}
                />
              </div>
            </div>
            {fout && <p className="formfout" role="alert">{fout}</p>}

            {weg?.contract && (
              <VerwijderSheet
                titel="Contract verwijderen?"
                actie={() => deleteLoonContract(baan._id, weg.contract.id)}
                onVerwijderd={() => onGewijzigd('Contract verwijderd')}
                onSluit={() => setWeg(null)}
              >
                Het contract vanaf <strong>{formatDatum(weg.contract.since)}</strong> verdwijnt definitief{weg.contract.document && ', met het document'}.
              </VerwijderSheet>
            )}
            {weg?.baan && (
              <VerwijderSheet
                titel="Werkgever verwijderen?"
                actie={() => deleteBaan(baan._id)}
                onVerwijderd={() => sluit(`${baan.employer} verwijderd`)}
                onSluit={() => setWeg(null)}
                tip="Ben je uit dienst, vul dan liever een laatste dag in bij het contract."
              >
                <strong>{baan.employer}</strong> verdwijnt definitief, met alle contracten en documenten.
              </VerwijderSheet>
            )}
          </div>
        )}
      </DetailPagina>

      {(sheet === 'contract' || sheet?.contract) && (
        <LoondienstSheet
          baan={baan}
          contract={sheet.contract ?? null}
          onOpgeslagen={(_, tekst) => onGewijzigd(tekst)}
          onSluit={() => setSheet(null)}
        />
      )}
      {sheet === 'bonus' && <BonusSheet baan={baan} jaar={jaar} onOpgeslagen={onGewijzigd} onSluit={() => setSheet(null)} />}
      {sheet === 'baan' && <BaanSheet baan={baan} onOpgeslagen={onGewijzigd} onSluit={() => setSheet(null)} />}
      {lezer && (
        <Suspense fallback={null}>
          <PdfLezer
            bron={{ sleutel: `loon-${lezer.document.fileId}`, laad: () => getLoonDocumentPdf(baan._id, lezer.id) }}
            titel={baan.employer}
            onSluit={() => setLezer(null)}
          />
        </Suspense>
      )}
    </>
  )
}

function BonusSheet({ baan, jaar, onOpgeslagen, onSluit }) {
  const [naam, setNaam] = useState('Bonus')
  const [bedrag, setBedrag] = useState('')
  const [maand, setMaand] = useState(12)

  async function bewaar() {
    const amount = naarCenten(bedrag)
    if (amount == null) throw new Error('Vul een bedrag in, bijvoorbeeld 1.500.')
    const date = `${jaar}-${String(maand).padStart(2, '0')}-01T00:00:00Z`
    await updateBaan(baan._id, { bonuses: [...baan.bonuses, { name: naam.trim(), amount, date }] })
    onOpgeslagen('Bonus toegevoegd')
  }

  return (
    <KleinFormulier titel={`Bonus in ${jaar} toevoegen`} bewaar={bewaar} onSluit={onSluit} knop="Toevoegen">
      <GeldVeld label="Bruto bedrag" waarde={bedrag} onChange={setBedrag} required />
      <label className="veld">
        <span className="veld__label">Uitbetaald in</span>
        <select className="invoer" value={maand} onChange={(e) => setMaand(Number(e.target.value))}>
          {MAANDEN.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </label>
      <label className="veld">
        <span className="veld__label">Naam</span>
        <input className="invoer" value={naam} onChange={(e) => setNaam(e.target.value)} required maxLength={80} />
      </label>
    </KleinFormulier>
  )
}

function BaanSheet({ baan, onOpgeslagen, onSluit }) {
  const [form, setForm] = useState({ employer: baan.employer, startDate: naarInputDatum(baan.startDate), notes: baan.notes ?? '' })
  const wijzig = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  async function bewaar() {
    await updateBaan(baan._id, { employer: form.employer.trim(), startDate: vanInputDatum(form.startDate), notes: form.notes.trim() || null })
    onOpgeslagen('Opgeslagen')
  }

  return (
    <KleinFormulier titel="Werkgever bewerken" bewaar={bewaar} onSluit={onSluit}>
      <label className="veld">
        <span className="veld__label">Werkgever</span>
        <input className="invoer" name="employer" value={form.employer} onChange={wijzig} required maxLength={80} />
      </label>
      <label className="veld">
        <span className="veld__label">In dienst sinds</span>
        <input className="invoer" type="date" name="startDate" value={form.startDate} onChange={wijzig} />
        <span className="veld__hint">Alleen nodig als dat eerder was dan je oudste contract hier.</span>
      </label>
      <label className="veld">
        <span className="veld__label">Notities</span>
        <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} maxLength={4000} />
      </label>
    </KleinFormulier>
  )
}

export default LoondienstPaneel
