import { useRef, useState } from 'react'
import { DocumentArrowUpIcon, SparklesIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { addPostDocument, createPost, leesStuk, updatePost } from '../api'
import { naarInputDatum, vanInputDatum } from '../utils/datum'
import { naarCenten, naarInvoer } from '../utils/geld'
import { ACCEPTEER, AKTE, BELASTING_SOORTEN, BOX3_TYPES, BOX3_VELDEN, box3Label, voorbereiden } from '../utils/belasting'
import Sheet from './Sheet'
import './Formulier.css'
import './Belasting.css'
import './ContractSheet.css' // kaart "Claude vult het in" (polis)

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
    // Bezit & schulden (box 3)
    asset: post?.asset ?? 'bank',
    accountNumber: post?.box3?.accountNumber ?? '',
    box3: Object.fromEntries(BOX3_VELDEN.map(({ veld }) => [veld, naarInvoer(post?.box3?.[veld])])),
    // Giften
    anbi: post?.gift?.anbi ?? true,
    rsin: post?.gift?.rsin ?? '',
    deed: post?.gift?.deed ?? 'private',
    deedNumber: post?.gift?.deedNumber ?? '',
    deedStart: naarInputDatum(post?.gift?.deedStart),
    deedYears: String(post?.gift?.deedYears ?? 5),
  }
}

// Cijfers die Claude las (box 3 of gift) over het formulier heen; wat hij niet vond blijft staan
function cijfersGelezen(uit, g) {
  if (g.box3) {
    uit.box3 = { ...uit.box3 }
    for (const { veld } of BOX3_VELDEN) if (g.box3[veld] != null) uit.box3[veld] = naarInvoer(g.box3[veld])
    if (g.box3.accountNumber) uit.accountNumber = g.box3.accountNumber
  }
  if (g.gift) {
    if (g.gift.anbi != null) uit.anbi = g.gift.anbi
    for (const veld of ['rsin', 'deed', 'deedNumber']) if (g.gift[veld]) uit[veld] = g.gift[veld]
    if (g.gift.deedStart) uit.deedStart = naarInputDatum(g.gift.deedStart)
    if (g.gift.deedYears) uit.deedYears = String(g.gift.deedYears)
  }
}

// Wat Claude las over het formulier heen leggen. Nieuw: alles wat hij vond. Bewerken: alleen
// bedragen, datum, van wie en de cijfers (je eigen titel, soort en type blijven), notities als die nog leeg zijn.
function metGelezen(form, gelezen, nieuw, jaren) {
  const g = Object.fromEntries(Object.entries(gelezen).filter(([, v]) => v != null && v !== ''))
  const uit = { ...form }
  if (g.counterparty) uit.counterparty = g.counterparty
  if (g.amount != null) uit.bedrag = naarInvoer(g.amount)
  if (g.date) uit.date = naarInputDatum(g.date)
  if (!form.notes && g.notes) uit.notes = g.notes
  cijfersGelezen(uit, g)
  if (nieuw) {
    if (g.asset) uit.asset = g.asset
    if (g.kind) {
      uit.kind = g.kind
      uit.recurring = BELASTING_SOORTEN[g.kind].terugkerend
    }
    if (g.title) uit.title = g.title
    if (g.year && jaren.includes(g.year)) uit.year = g.year
    uit.periodic = Boolean(g.periodic)
  }
  return uit
}

// Post voor de belasting toevoegen (post = null) of bewerken.
// Verplicht: soort en titel. Bedrag en documenten mogen later, dan staat hij als "verwacht"
// op de checklist. Bij nieuw kun je meteen bestanden kiezen; die worden na het opslaan bewaard.
// - Nieuw: kies bovenaan het stuk (PDF of foto), dan vult Claude het formulier in.
// - voorinvulling: { gelezen, bron } wat Claude uit een bewaard document las (bij bewerken)
// - jaren: waaruit je het belastingjaar kiest; jaar: het jaar dat je nu bekijkt
// - onOpgeslagen(post)
function PostSheet({ post = null, voorinvulling = null, jaar, jaren, soort = null, onOpgeslagen, onSluit }) {
  const nieuw = post === null
  const [form, setForm] = useState(() => {
    const basis = velden(post, jaar, soort)
    return voorinvulling ? metGelezen(basis, voorinvulling.gelezen, nieuw, jaren) : basis
  })
  const [bestanden, setBestanden] = useState([])
  // null | 'bezig' | { klaar: naam, jaar? } | { fout }
  const [lezen, setLezen] = useState(voorinvulling ? { klaar: voorinvulling.bron, jaar: voorinvulling.gelezen.year } : null)
  const leesKiezer = useRef(null)
  const gekoppeld = Boolean(post?.linked) // bedrag komt uit Vaste lasten
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)
  const info = BELASTING_SOORTEN[form.kind]
  const box3 = form.kind === 'bank' ? BOX3_TYPES[form.asset] : null

  function zet(veld, waarde) {
    setForm((f) => ({ ...f, [veld]: waarde }))
  }

  // Andere soort: "komt elk jaar terug" volgt de soort, zolang het een nieuwe post is
  function kiesSoort(kind) {
    setForm((f) => ({ ...f, kind, recurring: nieuw ? BELASTING_SOORTEN[kind].terugkerend : f.recurring }))
  }

  async function kiesBestanden(e) {
    const lijst = e.target.files
    const { bestanden: klaar, fout: f } = await voorbereiden(lijst)
    e.target.value = ''
    if (f) return setFout(f)
    setFout(null)
    setBestanden((b) => [...b, ...klaar])
  }

  // Eén stuk kiezen en laten lezen; het wordt ook bewaard bij het opslaan
  async function kiesEnLees(e) {
    const { bestanden: klaar, fout: f } = await voorbereiden(e.target.files)
    e.target.value = ''
    if (f) return setLezen({ fout: f })
    const [stuk] = klaar
    if (!stuk) return
    setBestanden((b) => [stuk, ...b])
    setLezen('bezig')
    try {
      const gelezen = await leesStuk(stuk)
      setForm((huidig) => metGelezen(huidig, gelezen, true, jaren))
      setLezen({ klaar: stuk.name, jaar: gelezen.year })
    } catch (err) {
      setLezen({ fout: err.message })
    }
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    const amount = naarCenten(form.bedrag)
    if (form.bedrag.trim() && amount === null) return setFout('Vul een geldig bedrag in, bijvoorbeeld 125,50')
    // Box 3: alleen de cijfers die bij het type horen (ander type gekozen = de rest leeg)
    let box3 = null
    if (form.kind === 'bank') {
      box3 = { accountNumber: form.accountNumber || null }
      for (const v of BOX3_VELDEN) {
        const tekst = v.types.includes(form.asset) ? form.box3[v.veld] : ''
        const centen = naarCenten(tekst)
        if (tekst.trim() && centen === null) return setFout(`Vul bij "${box3Label(v, form.asset)}" een geldig bedrag in`)
        box3[v.veld] = centen
      }
    }
    const gift =
      form.kind === 'gift'
        ? {
            anbi: form.anbi,
            rsin: form.rsin || null,
            ...(form.periodic && {
              deed: form.deed,
              deedNumber: form.deedNumber || null,
              deedStart: form.deedStart ? vanInputDatum(form.deedStart) : null,
              deedYears: Number(form.deedYears) || null,
            }),
          }
        : null
    const gegevens = {
      asset: form.kind === 'bank' ? form.asset : null,
      box3,
      gift,
      kind: form.kind,
      title: form.title,
      counterparty: form.counterparty || null,
      ...(gekoppeld ? {} : { amount }),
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
          <button type="submit" form="post-form" className="btn btn--primair" disabled={bezig || lezen === 'bezig'}>
            {bezig ? 'Opslaan…' : nieuw ? 'Toevoegen' : 'Opslaan'}
          </button>
        </>
      )}
    >
      {({ sluit }) => (
        <form id="post-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {(nieuw || lezen) && (
            <div className={`polis ${lezen?.fout ? 'polis--fout' : ''}`}>
              <input ref={leesKiezer} type="file" accept={ACCEPTEER} hidden onChange={kiesEnLees} />
              {lezen === 'bezig' ? (
                <p className="polis__tekst">
                  <SparklesIcon aria-hidden className="polis__bezig" />
                  Claude leest het stuk… <span className="zwak-tekst">een paar tellen</span>
                </p>
              ) : lezen?.klaar ? (
                <p className="polis__tekst">
                  <SparklesIcon aria-hidden />
                  <span>
                    Ingevuld uit <strong>{lezen.klaar}</strong>. Controleer {nieuw ? 'de gegevens' : 'bedrag en datum'}.
                    {lezen.jaar && lezen.jaar !== Number(form.year) && <> Let op: het stuk gaat over {lezen.jaar}.</>}
                  </span>
                </p>
              ) : (
                <>
                  <p className="polis__tekst">
                    <DocumentArrowUpIcon aria-hidden />
                    <span>
                      {lezen?.fout ? <>{lezen.fout}. Vul het zelf in; het stuk wordt wel bewaard.</> : <>Heb je het stuk al (PDF of foto)? Dan vult Claude dit formulier voor je in.</>}
                    </span>
                  </p>
                  <button type="button" className="btn" onClick={() => leesKiezer.current?.click()}>
                    Kies stuk
                  </button>
                </>
              )}
            </div>
          )}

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

          {box3 && (
            <div className="veld">
              <span className="veld__label" id="post-type">Type</span>
              <div className="keuzes" role="radiogroup" aria-labelledby="post-type">
                {Object.entries(BOX3_TYPES).map(([id, { label }]) => (
                  <button key={id} type="button" role="radio" aria-checked={form.asset === id} className="keuze" onClick={() => zet('asset', id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">{form.kind === 'gift' ? 'Goed doel' : box3 ? box3.van : 'Van wie'} <small>optioneel</small></span>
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
            <Geld
              label={box3 ? `${box3.bedrag} ${form.year}` : 'Bedrag'}
              optioneel={!box3}
              waarde={form.bedrag}
              onChange={(w) => zet('bedrag', w)}
              disabled={gekoppeld}
              hint={gekoppeld ? 'Rekent mee uit Vaste lasten' : box3 && form.asset === 'debt' ? 'Telt af van je bezit' : null}
            />
            {box3 ? (
              <label className="veld">
                <span className="veld__label">{form.asset === 'debt' ? 'Kenmerk' : 'Rekeningnummer'} <small>optioneel</small></span>
                <input className="invoer cijfers" value={form.accountNumber} onChange={(e) => zet('accountNumber', e.target.value)} maxLength={40} />
              </label>
            ) : (
              <label className="veld">
                <span className="veld__label">Datum <small>optioneel</small></span>
                <input className="invoer" type="date" value={form.date} onChange={(e) => zet('date', e.target.value)} />
              </label>
            )}
          </div>

          {box3 && (() => {
            const velden = BOX3_VELDEN.filter((v) => v.types.includes(form.asset))
            const veld = (v) => (
              <Geld
                key={v.veld}
                label={box3Label(v, form.asset)}
                hint={v.hint}
                waarde={form.box3[v.veld]}
                onChange={(w) => setForm((f) => ({ ...f, box3: { ...f.box3, [v.veld]: w } }))}
              />
            )
            const extra = velden.filter((v) => !v.aangifte)
            return (
              <>
                {velden.some((v) => v.aangifte) && <div className="velden__rij">{velden.filter((v) => v.aangifte).map(veld)}</div>}
                <details className="post-sheet__extra" open={extra.some((v) => form.box3[v.veld])}>
                  <summary>Werkelijk rendement <small>optioneel</small></summary>
                  <p className="veld__hint">
                    Alleen nodig als je wilt aantonen dat je werkelijke rendement lager was dan waar de Belastingdienst mee rekent.
                    {form.asset !== 'debt' && ' De stand op 31 december staat volgend jaar vanzelf als stand op 1 januari.'}
                  </p>
                  <div className="post-sheet__raster">{extra.map(veld)}</div>
                </details>
              </>
            )
          })()}

          {form.kind === 'gift' && (
            <>
              <label className="vink">
                <input type="checkbox" checked={form.anbi} onChange={(e) => zet('anbi', e.target.checked)} />
                <span>
                  Het goede doel is een ANBI
                  <small>Alleen dan telt de gift mee. Je vindt het in het ANBI-register van de Belastingdienst.</small>
                </span>
              </label>
              <label className="veld">
                <span className="veld__label">RSIN of fiscaal nummer <small>optioneel</small></span>
                <input className="invoer cijfers" value={form.rsin} onChange={(e) => zet('rsin', e.target.value)} maxLength={20} />
              </label>
              <label className="vink">
                <input type="checkbox" checked={form.periodic} onChange={(e) => zet('periodic', e.target.checked)} />
                <span>
                  Periodieke gift
                  <small>Vastgelegd in een akte voor minstens vijf jaar; dan geldt geen drempel.</small>
                </span>
              </label>
              {form.periodic && (
                <div className="post-sheet__raster">
                  <label className="veld">
                    <span className="veld__label">Vastgelegd in</span>
                    <select className="invoer" value={form.deed} onChange={(e) => zet('deed', e.target.value)}>
                      {Object.entries(AKTE).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  </label>
                  <label className="veld">
                    <span className="veld__label">Transactienummer</span>
                    <input className="invoer cijfers" value={form.deedNumber} onChange={(e) => zet('deedNumber', e.target.value)} maxLength={40} />
                  </label>
                  <label className="veld">
                    <span className="veld__label">Ingangsdatum</span>
                    <input className="invoer" type="date" value={form.deedStart} onChange={(e) => zet('deedStart', e.target.value)} />
                  </label>
                  <label className="veld">
                    <span className="veld__label">Looptijd (jaren)</span>
                    <input className="invoer cijfers" type="number" min={1} max={99} value={form.deedYears} onChange={(e) => zet('deedYears', e.target.value)} />
                  </label>
                </div>
              )}
            </>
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

// Bedrag in euro's (als tekst, zoals je het typt)
function Geld({ label, waarde, onChange, hint = null, disabled = false, optioneel = true }) {
  return (
    <label className="veld">
      <span className="veld__label">{label} {optioneel && <small>optioneel</small>}</span>
      <span className="invoer-groep">
        <span className="invoer-groep__voor">€</span>
        <input className="invoer cijfers" inputMode="decimal" value={waarde} onChange={(e) => onChange(e.target.value)} placeholder="0,00" disabled={disabled} />
      </span>
      {hint && <span className="veld__hint">{hint}</span>}
    </label>
  )
}

export default PostSheet
