import { lazy, Suspense, useRef, useState } from 'react'
import { DocumentArrowUpIcon, DocumentTextIcon, PencilSquareIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { addLoonDocument, deleteBaan, deleteLoonContract, getLoonDocumentPdf, updateBaan } from '../api'
import { dagenTot, euro, naarCenten } from '../utils/geld'
import { formatDatum, naarInputDatum, vanInputDatum } from '../utils/datum'
import { betaaldIn, loonTekst, LOON_PER, MAANDEN } from '../utils/loon'
import GeldVeld from './GeldVeld'
import LoondienstSheet from './LoondienstSheet'
import LoonOpbouw from './LoonOpbouw'
import Popmenu from './Popmenu'
import Sheet from './Sheet'
import './Formulier.css'
import './ContractPaneel.css'
import './Financien.css'

const DocumentLezer = lazy(() => import('./HandleidingLezer'))
const MAX_MB = 30

// Eén werkgever: het loon van nu, de opbouw van het gekozen jaar, de contracten en de bonussen.
// Props: baan, jaar, onGewijzigd(tekst?), onSluit
function LoondienstPaneel({ baan, jaar, onGewijzigd, onSluit }) {
  const [sheet, setSheet] = useState(null) // null | 'contract' | 'bonus' | 'baan' | { contract }
  const [lezer, setLezer] = useState(null) // contract waarvan het document open is
  const [uploadVoor, setUploadVoor] = useState(null)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)
  const nu = baan.terms.find((t) => t.id === baan.currentTermId)
  const bonussen = baan.bonuses.filter((b) => Number(b.date.slice(0, 4)) === jaar)
  const dagenTotEinde = dagenTot(baan.endDate)

  async function doe(actie, tekst, sluit) {
    setFout(null)
    try {
      await actie()
      onGewijzigd(tekst)
      sluit?.()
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
      onKies: () =>
        window.confirm(`Contract vanaf ${formatDatum(t.since)} verwijderen${t.document ? ', met het document' : ''}?`) &&
        doe(() => deleteLoonContract(baan._id, t.id), 'Contract verwijderd'),
    },
  ].filter(Boolean)

  return (
    <>
      <Sheet titel={baan.employer} onSluit={onSluit} focusVeld={false}>
        {({ sluit }) => (
          <div className="contract">
            <section className="contract__bedrag">
              <span className="contract__bedrag-groot serif cijfers">{euro(nu.salary)}</span>
              <span className="contract__bedrag-per">{LOON_PER[nu.per].label}</span>
              <span className="contract__bedrag-maand">
                {[`Bruto, vanaf ${formatDatum(nu.since)}`, nu.hours && `${String(nu.hours).replace('.', ',')} uur per week`].filter(Boolean).join(' · ')}
              </span>
            </section>
            {baan.endDate && (
              <p className="contract__let-op contract__let-op--stil">
                {dagenTotEinde < 0 ? 'Uit dienst sinds' : 'Loopt tot en met'} {formatDatum(baan.endDate)}.
              </p>
            )}

            <section aria-labelledby="kop-opbouw">
              <h3 id="kop-opbouw" className="contract__kop">Verwacht in {jaar}</h3>
              {baan.year.gross > 0
                ? <LoonOpbouw totaal={baan.year} vakantie={betaaldIn(baan.year.months, 'holiday')} />
                : <p className="loon__leeg">Geen loon in {jaar}.</p>}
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
                        onClick={() => doe(() => updateBaan(baan._id, { bonuses: baan.bonuses.filter((x) => x !== b) }), 'Bonus verwijderd')}
                      >
                        <XMarkIcon aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {baan.notes && (
              <section>
                <h3 className="contract__kop">Notities</h3>
                <p className="contract__notities">{baan.notes}</p>
              </section>
            )}
            {fout && <p className="formfout" role="alert">{fout}</p>}

            <div className="contract__acties">
              <button type="button" className="btn" onClick={() => setSheet('baan')}>
                <PencilSquareIcon aria-hidden />
                Werkgever bewerken
              </button>
              <button
                type="button"
                className="btn btn--stil contract__gevaar"
                onClick={() =>
                  window.confirm(`${baan.employer} verwijderen, met alle contracten en documenten? Dit kan niet ongedaan worden. Ben je uit dienst, vul dan liever een laatste dag in bij het contract.`) &&
                  doe(() => deleteBaan(baan._id), `${baan.employer} verwijderd`, sluit)
                }
              >
                <TrashIcon aria-hidden />
                Verwijderen
              </button>
            </div>
          </div>
        )}
      </Sheet>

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
          <DocumentLezer
            bron={{ sleutel: `loon-${lezer.document.fileId}`, laad: () => getLoonDocumentPdf(baan._id, lezer.id) }}
            titel={baan.employer}
            onSluit={() => setLezer(null)}
          />
        </Suspense>
      )}
    </>
  )
}

// Klein formulier in een sheet: opslaan, fout tonen, sluiten. bewaar() doet het werk.
function KleinFormulier({ titel, bewaar, onSluit, children }) {
  const [fout, setFout] = useState(null)
  const [bezig, setBezig] = useState(false)
  async function opslaan(e, sluit) {
    e.preventDefault()
    setBezig(true)
    try {
      await bewaar()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }
  return (
    <Sheet
      titel={titel}
      onSluit={onSluit}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="klein-form" className="btn btn--primair" disabled={bezig}>Opslaan</button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="klein-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {children}
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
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
    <KleinFormulier titel={`Bonus in ${jaar}`} bewaar={bewaar} onSluit={onSluit}>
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
