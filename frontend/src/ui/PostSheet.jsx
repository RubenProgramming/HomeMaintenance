import { useRef, useState } from 'react'
import { DocumentArrowUpIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { addPostDocument, createPost, updatePost } from '../api'
import { naarInputDatum, vanInputDatum } from '../utils/datum'
import { naarCenten, naarInvoer } from '../utils/geld'
import { ACCEPTEER, BELASTING_SOORTEN, MAX_MB } from '../utils/belasting'
import Sheet from './Sheet'
import './Formulier.css'
import './Belasting.css'

function velden(post, jaar, soort) {
  const kind = post?.kind ?? soort ?? 'pension'
  return {
    year: post?.year ?? jaar,
    kind,
    title: post?.title ?? '',
    counterparty: post?.counterparty ?? '',
    bedrag: naarInvoer(post?.amount),
    date: naarInputDatum(post?.date),
    binnen: post ? post.status === 'received' : false,
    recurring: post?.recurring ?? BELASTING_SOORTEN[kind].terugkerend,
    periodic: post?.periodic ?? false,
    notes: post?.notes ?? '',
  }
}

// Post voor de belasting toevoegen (post = null) of bewerken.
// Verplicht: soort en titel. Bedrag en documenten mogen later, dan staat hij als "verwacht"
// op de checklist. Bij nieuw kun je meteen bestanden kiezen; die worden na het opslaan bewaard.
// - jaren: waaruit je het belastingjaar kiest; jaar: het jaar dat je nu bekijkt
// - onOpgeslagen(post)
function PostSheet({ post = null, jaar, jaren, soort = null, onOpgeslagen, onSluit }) {
  const nieuw = post === null
  const [form, setForm] = useState(() => velden(post, jaar, soort))
  const [bestanden, setBestanden] = useState([])
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)
  const info = BELASTING_SOORTEN[form.kind]

  function zet(veld, waarde) {
    setForm((f) => ({ ...f, [veld]: waarde }))
  }

  // Andere soort: "komt elk jaar terug" volgt de soort, zolang het een nieuwe post is
  function kiesSoort(kind) {
    setForm((f) => ({ ...f, kind, recurring: nieuw ? BELASTING_SOORTEN[kind].terugkerend : f.recurring }))
  }

  function kiesBestanden(e) {
    const gekozen = [...(e.target.files ?? [])]
    e.target.value = ''
    const teGroot = gekozen.find((f) => f.size > MAX_MB * 1024 * 1024)
    if (teGroot) return setFout(`${teGroot.name} is groter dan ${MAX_MB} MB`)
    setFout(null)
    setBestanden((b) => [...b, ...gekozen])
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    const amount = naarCenten(form.bedrag)
    if (form.bedrag.trim() && amount === null) return setFout('Vul een geldig bedrag in, bijvoorbeeld 125,50')
    const gegevens = {
      kind: form.kind,
      title: form.title,
      counterparty: form.counterparty || null,
      amount,
      date: form.date ? vanInputDatum(form.date) : null,
      recurring: form.recurring,
      periodic: form.kind === 'gift' && form.periodic,
      notes: form.notes || null,
    }
    // Status: met een document of "al binnen" aangevinkt = binnen. "Dit jaar niet nodig" blijft staan.
    const binnen = form.binnen || bestanden.length > 0
    if (nieuw || post.status !== 'skipped') gegevens.status = binnen ? 'received' : 'expected'

    setBezig(true)
    setFout(null)
    try {
      let opgeslagen = nieuw
        ? await createPost({ ...gegevens, year: Number(form.year) })
        : await updatePost(post._id, gegevens)
      for (const bestand of bestanden) {
        opgeslagen = await addPostDocument(opgeslagen._id, bestand)
      }
      onOpgeslagen(opgeslagen)
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel={nieuw ? 'Nieuw voor de belasting' : 'Post bewerken'}
      onSluit={onSluit}
      focusVeld={!nieuw}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="post-form" className="btn btn--primair" disabled={bezig}>
            {bezig ? 'Opslaan…' : nieuw ? 'Toevoegen' : 'Opslaan'}
          </button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="post-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          <div className="veld">
            <span className="veld__label" id="post-soort">Soort</span>
            <div className="keuzes" role="radiogroup" aria-labelledby="post-soort">
              {Object.entries(BELASTING_SOORTEN).map(([id, { label, icoon: Icoon }]) => (
                <button key={id} type="button" role="radio" aria-checked={form.kind === id} className="keuze keuze--icoon" onClick={() => kiesSoort(id)}>
                  <Icoon aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            <span className="veld__hint">{info.hint}</span>
          </div>

          <label className="veld">
            <span className="veld__label">Wat</span>
            <input
              className="invoer"
              value={form.title}
              onChange={(e) => zet('title', e.target.value)}
              required
              maxLength={100}
              list={info.voorbeelden.length ? `voorbeelden-${form.kind}` : undefined}
              placeholder={info.voorbeelden[0] ?? 'Bijvoorbeeld: kosten kinderopvang'}
            />
            <datalist id={`voorbeelden-${form.kind}`}>
              {info.voorbeelden.map((v) => <option key={v} value={v} />)}
            </datalist>
          </label>

          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">{form.kind === 'gift' ? 'Goed doel' : 'Van wie'} <small>optioneel</small></span>
              <input className="invoer" value={form.counterparty} onChange={(e) => zet('counterparty', e.target.value)} maxLength={100} />
            </label>
            {nieuw ? (
              <label className="veld">
                <span className="veld__label">Belastingjaar</span>
                <select className="invoer" value={form.year} onChange={(e) => zet('year', e.target.value)}>
                  {jaren.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </label>
            ) : (
              <div className="veld">
                <span className="veld__label">Belastingjaar</span>
                <span className="post-sheet__jaar cijfers">{post.year}</span>
              </div>
            )}
          </div>

          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">Bedrag <small>optioneel</small></span>
              <span className="invoer-groep">
                <span className="invoer-groep__voor">€</span>
                <input className="invoer cijfers" inputMode="decimal" value={form.bedrag} onChange={(e) => zet('bedrag', e.target.value)} placeholder="0,00" />
              </span>
            </label>
            <label className="veld">
              <span className="veld__label">Datum <small>optioneel</small></span>
              <input className="invoer" type="date" value={form.date} onChange={(e) => zet('date', e.target.value)} />
            </label>
          </div>

          {form.kind === 'gift' && (
            <label className="vink">
              <input type="checkbox" checked={form.periodic} onChange={(e) => zet('periodic', e.target.checked)} />
              <span>
                Periodieke gift
                <small>Vastgelegd voor minstens vijf jaar; dan geldt geen drempel.</small>
              </span>
            </label>
          )}

          <label className="vink">
            <input type="checkbox" checked={form.recurring} onChange={(e) => zet('recurring', e.target.checked)} />
            <span>
              Komt elk jaar terug
              <small>Staat volgend jaar vanzelf als verwacht op je lijst.</small>
            </span>
          </label>

          <div className="veld">
            <span className="veld__label">Documenten <small>PDF of foto</small></span>
            <input ref={kiezer} type="file" accept={ACCEPTEER} multiple hidden onChange={kiesBestanden} />
            {bestanden.length > 0 && (
              <ul className="post-sheet__bestanden">
                {bestanden.map((b, i) => (
                  <li key={`${b.name}-${i}`}>
                    <span>{b.name}</span>
                    <button type="button" className="btn btn--stil btn--icoon" aria-label={`${b.name} weghalen`} onClick={() => setBestanden((lijst) => lijst.filter((_, j) => j !== i))}>
                      <XMarkIcon aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn post-sheet__kies" onClick={() => kiezer.current?.click()}>
              <DocumentArrowUpIcon aria-hidden />
              {nieuw ? 'Bestanden kiezen' : 'Bestanden toevoegen'}
            </button>
            {bestanden.length === 0 && (nieuw || post.status !== 'skipped') && (
              <label className="vink vink--klein">
                <input type="checkbox" checked={form.binnen} onChange={(e) => zet('binnen', e.target.checked)} />
                <span>Al binnen, zonder document (bijvoorbeeld in je bankapp)</span>
              </label>
            )}
          </div>

          <label className="veld">
            <span className="veld__label">Notities <small>optioneel</small></span>
            <textarea className="invoer" rows={3} value={form.notes} onChange={(e) => zet('notes', e.target.value)} maxLength={4000} />
          </label>

          {fout && <p className="formfout">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default PostSheet
