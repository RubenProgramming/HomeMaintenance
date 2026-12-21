import { useRef, useState } from 'react'
import { DocumentArrowUpIcon, SparklesIcon } from '@heroicons/react/20/solid'
import { addLoonDocument, createBaan, createLoonContract, leesArbeidscontract, updateLoonContract } from '../api'
import { vanInputDatum } from '../utils/datum'
import { contractNaarForm, contractUitForm, LOON_PER, MAANDEN, vulAan } from '../utils/loon'
import GeldVeld from './GeldVeld'
import Info from './Info'
import MeerDetails from './MeerDetails'
import Sheet from './Sheet'
import './Formulier.css'
import './ContractSheet.css'

const MAX_MB = 30
// De melding staat onderaan een lang formulier: in beeld schuiven
const toonFout = (el) => el?.scrollIntoView({ block: 'nearest' })

// Arbeidscontract invullen. Drie manieren:
// - baan = null: nieuwe loondienst, met het eerste contract
// - baan: nieuw contract of nieuw loon bij deze werkgever; begint met de gegevens van het huidige
// - baan + contract: een bestaand contract bewerken
// Bij een nieuw contract kun je de PDF kiezen: Claude vult het formulier in en jij controleert het.
// onOpgeslagen(baan, tekst)
function LoondienstSheet({ baan = null, contract = null, onOpgeslagen, onSluit }) {
  const bewerken = contract !== null
  const [form, setForm] = useState(() => {
    const huidig = contract ?? baan?.terms.find((t) => t.id === baan.currentTermId) ?? null
    return {
      ...contractNaarForm(huidig),
      ...(!bewerken && { since: '', until: '' }),
      employer: '',
      startDate: '',
      notes: '',
    }
  })
  const [bestand, setBestand] = useState(null)
  const [lezen, setLezen] = useState(null) // null | 'bezig' | 'klaar' | { fout }
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)

  const zet = (veld, waarde) => setForm((f) => ({ ...f, [veld]: waarde }))
  const wijzig = (e) => zet(e.target.name, e.target.value)

  async function kiesPdf(e) {
    const f = e.target.files?.[0]
    e.target.value = '' // zelfde bestand nog eens kiezen moet ook kunnen
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) return setLezen({ fout: `Dit bestand is groter dan ${MAX_MB} MB` })
    setBestand(f)
    setLezen('bezig')
    try {
      const gelezen = await leesArbeidscontract(f)
      setForm((oud) => vulAan(oud, gelezen))
      setLezen('klaar')
    } catch (err) {
      setLezen({ fout: err.message })
    }
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    setFout(null)
    setBezig(true)
    try {
      const gegevens = contractUitForm(form)
      let resultaat
      if (bewerken) resultaat = await updateLoonContract(baan._id, contract.id, gegevens)
      else if (baan) resultaat = await createLoonContract(baan._id, gegevens)
      else {
        resultaat = await createBaan({
          employer: form.employer.trim(),
          startDate: vanInputDatum(form.startDate),
          notes: form.notes.trim() || null,
          term: gegevens,
        })
      }
      let tekst = bewerken ? 'Opgeslagen' : baan ? 'Nieuw contract toegevoegd' : `${resultaat.employer} toegevoegd`
      // Het document pas bewaren als het contract er is. Mislukt dat, dan staat het contract er wel.
      if (bestand) {
        try {
          const nieuw = resultaat.terms.find((t) => t.since.slice(0, 10) === form.since)
          resultaat = await addLoonDocument(resultaat._id, nieuw.id, bestand)
        } catch {
          tekst += ', maar het document is niet bewaard'
        }
      }
      onOpgeslagen?.(resultaat, tekst)
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  const per = LOON_PER[form.per].label

  return (
    <Sheet
      titel={bewerken ? 'Contract bewerken' : baan ? `Nieuw contract bij ${baan.employer}` : 'Loondienst toevoegen'}
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="loon-form" className="btn btn--primair" disabled={bezig || lezen === 'bezig'}>
            {bezig ? 'Opslaan…' : bewerken ? 'Opslaan' : 'Toevoegen'}
          </button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="loon-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {!bewerken && (
            <div className={`polis ${lezen?.fout ? 'polis--fout' : ''}`}>
              <input ref={kiezer} type="file" accept="application/pdf,.pdf" hidden onChange={kiesPdf} />
              <p className="polis__tekst" aria-live="polite">
                {lezen === 'bezig' || lezen === 'klaar' ? (
                  <SparklesIcon aria-hidden className={lezen === 'bezig' ? 'polis__bezig' : undefined} />
                ) : (
                  <DocumentArrowUpIcon aria-hidden />
                )}
                <span>
                  {lezen === 'bezig' && <>Claude leest {bestand.name}…</>}
                  {lezen === 'klaar' && <>Ingevuld uit <strong>{bestand.name}</strong>. Controleer vooral het loon en de ingangsdatum.</>}
                  {lezen?.fout && <>{lezen.fout}. {bestand && 'Vul het zelf in; het document wordt wel bewaard.'}</>}
                  {!lezen && <>Heb je het contract als PDF? Dan vult Claude dit formulier voor je in.</>}
                </span>
              </p>
              {lezen !== 'bezig' && lezen !== 'klaar' && (
                <button type="button" className="btn" onClick={() => kiezer.current?.click()}>
                  {bestand ? 'Ander document' : 'Kies PDF'}
                </button>
              )}
            </div>
          )}

          {!baan && (
            <label className="veld">
              <span className="veld__label">Werkgever</span>
              <input className="invoer" name="employer" value={form.employer} onChange={wijzig} required maxLength={80} />
            </label>
          )}
          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">Ingangsdatum</span>
              <input className="invoer" type="date" name="since" value={form.since} onChange={wijzig} required />
            </label>
            {baan ? (
              <label className="veld">
                <span className="veld__label">Laatste dag <Info>Alleen bij een tijdelijk contract, of als je uit dienst gaat.</Info></span>
                <input className="invoer" type="date" name="until" value={form.until} onChange={wijzig} />
              </label>
            ) : (
              <label className="veld">
                <span className="veld__label">
                  In dienst sinds <Info>Alleen als dat eerder was dan de ingangsdatum. Nodig om je eerste vakantiegeld goed te berekenen.</Info>
                </span>
                <input className="invoer" type="date" name="startDate" value={form.startDate} onChange={wijzig} />
              </label>
            )}
          </div>
          {baan && !bewerken && <span className="veld__hint">Tot de ingangsdatum blijft je huidige contract tellen.</span>}

          <div className="bedrag-rij">
            <GeldVeld
              label="Bruto loon"
              waarde={form.salary}
              onChange={(w) => zet('salary', w)}
              required
              hint="Zonder vakantiegeld en toeslagen, voor de uren die je werkt."
            />
            <select className="invoer" name="per" value={form.per} onChange={wijzig} aria-label="Loonperiode">
              {Object.entries(LOON_PER).map(([waarde, { label }]) => <option key={waarde} value={waarde}>{label}</option>)}
            </select>
          </div>
          <GeldVeld
            label={`Eigen pensioenpremie ${per}`}
            waarde={form.pension}
            onChange={(w) => zet('pension', w)}
            hint="Wat er van je loon af gaat voor pensioen. Dit staat op je loonstrook, meestal niet in je contract."
          />
          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">Vakantiegeld (%)</span>
              <input className="invoer cijfers" inputMode="decimal" name="holidayPct" value={form.holidayPct} onChange={wijzig} required />
            </label>
            <label className="veld">
              <span className="veld__label">Uitbetaald</span>
              <select className="invoer" name="holidayMonth" value={form.holidayMonth} onChange={wijzig}>
                {MAANDEN.map((naam, i) => <option key={naam} value={i + 1}>In {naam}</option>)}
                <option value="">Elke keer bij het loon</option>
              </select>
            </label>
          </div>

          <MeerDetails
            samenvatting={baan ? '13e maand, uren' : 'einddatum, 13e maand, uren'}
            open={Boolean((!baan && form.until) || form.yearEndPct || (bewerken && form.hours))}
            key={lezen === 'klaar' ? 'gelezen' : 'leeg'}
          >
            {!baan && (
              <label className="veld">
                <span className="veld__label">Laatste dag <small>(tijdelijk contract of uit dienst)</small></span>
                <input className="invoer" type="date" name="until" value={form.until} onChange={wijzig} />
              </label>
            )}
            <div className="velden__rij">
              <label className="veld">
                <span className="veld__label">
                  13e maand (%) <Info>Of een andere eindejaarsuitkering: een percentage van je jaarloon, betaald in december. Een volle 13e maand is 8,33%.</Info>
                </span>
                <input className="invoer cijfers" inputMode="decimal" name="yearEndPct" value={form.yearEndPct} onChange={wijzig} placeholder="Geen" />
              </label>
              <label className="veld">
                <span className="veld__label">Uren per week</span>
                <input className="invoer cijfers" inputMode="decimal" name="hours" value={form.hours} onChange={wijzig} />
              </label>
            </div>
            {!baan && (
              <label className="veld">
                <span className="veld__label">Notities</span>
                <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} maxLength={4000} />
              </label>
            )}
          </MeerDetails>
          {/* Bij een bestaande werkgever is er geen notitieveld: laten zien wat Claude nog meer las */}
          {baan && form.notes && <p className="gedempt-tekst">Uit het document: {form.notes}</p>}

          {fout && <p key={fout} ref={toonFout} className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default LoondienstSheet
