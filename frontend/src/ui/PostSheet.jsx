import { useRef, useState } from 'react'
import { DocumentArrowUpIcon, SparklesIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { addPostDocument, createPost, leesStuk, updatePost } from '../api'
import { naarInputDatum, vanInputDatum } from '../utils/datum'
import { euro, naarCenten, naarInvoer } from '../utils/geld'
import GiftVelden from './GiftVelden'
import { ACCEPTEER, BELASTING_SOORTEN, giftNaarForm, giftUitForm, BOX3_TYPES, BOX3_VELDEN, box3Label, INKOMEN_TYPES, ZZP_VORM, zzpStukken, voorbereiden } from '../utils/belasting'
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
    notes: post?.notes ?? '',
    // Bezit & schulden (box 3)
    asset: post?.asset ?? 'bank',
    accountNumber: post?.box3?.accountNumber ?? '',
    box3: Object.fromEntries(BOX3_VELDEN.map(({ veld }) => [veld, naarInvoer(post?.box3?.[veld])])),
    // Inkomen: loon (fiscaal loon = bedrag) of eigen onderneming (winst = omzet − kosten)
    income: post?.income ?? 'salary',
    wageTax: naarInvoer(post?.wage?.wageTax),
    taxCredit: post?.wage?.taxCredit ?? null,
    revenue: naarInvoer(post?.business?.revenue),
    costs: naarInvoer(post?.business?.costs),
    vorm: post?.business?.form ?? 'other',
    kvk: post?.business?.kvk ?? '',
    kor: post?.business?.kor ?? false,
    ontvangen: post?.business?.received ?? [],
    // Giften: ANBI, RSIN, periodiek en de akte
    ...giftNaarForm(post?.gift, post?.periodic),
  }
}

// Cijfers die Claude las (box 3, inkomen of gift) over het formulier heen; wat hij niet vond blijft staan
function cijfersGelezen(uit, g) {
  if (g.wage) {
    if (g.wage.wageTax != null) uit.wageTax = naarInvoer(g.wage.wageTax)
    if (g.wage.taxCredit != null) uit.taxCredit = g.wage.taxCredit
  }
  if (g.business) {
    if (g.business.revenue != null) uit.revenue = naarInvoer(g.business.revenue)
    if (g.business.costs != null) uit.costs = naarInvoer(g.business.costs)
  }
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
    if (g.income) uit.income = g.income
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
  const inkomen = form.kind === 'income' ? INKOMEN_TYPES[form.income] : null
  const zzp = inkomen && form.income === 'business'
  // Winst zoals je typt (verlies negatief); null zolang omzet of kosten leeg of ongeldig is
  const omzet = naarCenten(form.revenue)
  const kosten = naarCenten(form.costs)
  const winst = zzp && omzet !== null && kosten !== null ? omzet - kosten : null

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
    const amount = zzp ? (winst === null ? null : Math.max(winst, 0)) : naarCenten(form.bedrag)
    if (!zzp && form.bedrag.trim() && amount === null) return setFout('Vul een geldig bedrag in, bijvoorbeeld 125,50')
    // Inkomen: alleen de cijfers die bij het type horen
    let wage = null
    let business = null
    if (form.kind === 'income' && !zzp) {
      const loonheffing = naarCenten(form.wageTax)
      if (form.wageTax.trim() && loonheffing === null) return setFout('Vul bij "Ingehouden loonheffing" een geldig bedrag in')
      wage = { wageTax: loonheffing, taxCredit: form.taxCredit }
    }
    if (zzp) {
      if (form.revenue.trim() && omzet === null) return setFout('Vul bij "Omzet" een geldig bedrag in')
      if (form.costs.trim() && kosten === null) return setFout('Vul bij "Kosten" een geldig bedrag in')
      const nodig = zzpStukken({ form: form.vorm, kor: form.kor }).map((s) => s.id)
      business = {
        revenue: omzet, costs: kosten, form: form.vorm, kvk: form.kvk.trim() || null, kor: form.kor,
        received: form.ontvangen.filter((id) => nodig.includes(id)),
      }
    }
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
    // Gift uit Vaste lasten: ANBI, periodiek en akte komen van het contract
    const giftHier = form.kind === 'gift' && !gekoppeld
    const gift = giftHier ? giftUitForm(form) : null
    const gegevens = {
      asset: form.kind === 'bank' ? form.asset : null,
      box3,
      income: form.kind === 'income' ? form.income : null,
      wage,
      business,
      ...(form.kind !== 'gift' || giftHier ? { gift, periodic: giftHier && form.periodic } : {}),
      kind: form.kind,
      title: form.title,
      counterparty: form.counterparty || null,
      amount, // uit Vaste lasten: een eigen bedrag (van de jaaropgave) gaat voor, leeg = weer het berekende
      date: form.date ? vanInputDatum(form.date) : null,
      recurring: form.recurring,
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
              placeholder={zzp ? 'Eigen onderneming' : (info.voorbeelden[0] ?? 'Bijvoorbeeld: kosten kinderopvang')}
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

          {inkomen && (
            <div className="veld">
              <span className="veld__label" id="post-inkomen">Type</span>
              <div className="keuzes" role="radiogroup" aria-labelledby="post-inkomen">
                {Object.entries(INKOMEN_TYPES).map(([id, { label }]) => (
                  <button key={id} type="button" role="radio" aria-checked={form.income === id} className="keuze" onClick={() => zet('income', id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">{form.kind === 'gift' ? 'Goed doel' : box3 ? box3.van : inkomen ? inkomen.van : 'Van wie'} <small>optioneel</small></span>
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

          {zzp && (
            <>
              <div className="velden__rij">
                <Geld label="Omzet" hint="Zonder btw, over het hele jaar" waarde={form.revenue} onChange={(w) => zet('revenue', w)} />
                <Geld label="Kosten" hint="Zonder btw; directe en algemene kosten samen" waarde={form.costs} onChange={(w) => zet('costs', w)} />
              </div>
              <p className="post-sheet__winst">
                <span>{winst !== null && winst < 0 ? 'Verlies' : 'Winst'}</span>
                <strong className="cijfers">{winst === null ? '–' : euro(Math.abs(winst))}</strong>
                <small>In Moneybird: Rapporten → Resultatenrekening, het nettoresultaat.</small>
              </p>
              <div className="veld">
                <span className="veld__label" id="post-vorm">Opgeven als</span>
                <div className="keuzes" role="radiogroup" aria-labelledby="post-vorm">
                  {Object.entries(ZZP_VORM).map(([id, { label }]) => (
                    <button key={id} type="button" role="radio" aria-checked={form.vorm === id} className="keuze" onClick={() => zet('vorm', id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <span className="veld__hint">{ZZP_VORM[form.vorm].hint}</span>
              </div>
              <div className="velden__rij">
                <label className="veld">
                  <span className="veld__label">KvK-nummer <small>optioneel</small></span>
                  <input className="invoer cijfers" value={form.kvk} onChange={(e) => zet('kvk', e.target.value)} maxLength={20} inputMode="numeric" />
                </label>
                <label className="vink post-sheet__kor">
                  <input type="checkbox" checked={form.kor} onChange={(e) => zet('kor', e.target.checked)} />
                  <span>
                    Kleineondernemersregeling (KOR)
                    <small>Dan doe je geen btw-aangiftes.</small>
                  </span>
                </label>
              </div>
              <fieldset className="veld post-sheet__stukken">
                <legend className="veld__label">Stukken die je al hebt</legend>
                {zzpStukken({ form: form.vorm, kor: form.kor }).map(({ id, label }) => (
                  <label key={id} className="vink vink--klein">
                    <input
                      type="checkbox"
                      checked={form.ontvangen.includes(id)}
                      onChange={(e) => zet('ontvangen', e.target.checked ? [...form.ontvangen, id] : form.ontvangen.filter((x) => x !== id))}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
            </>
          )}

          {!zzp && (
            <div className="velden__rij">
              <Geld
                label={box3 ? `${box3.bedrag} ${form.year}` : inkomen ? 'Fiscaal loon' : 'Bedrag'}
                optioneel={!box3}
                waarde={form.bedrag}
                onChange={(w) => zet('bedrag', w)}
                hint={
                  gekoppeld
                    ? `Berekend uit Vaste lasten: ${euro(post.calculatedAmount)}. Wijkt de jaaropgave af, vul dan dat bedrag in; leeg = weer het berekende.`
                    : box3 && form.asset === 'debt'
                      ? 'Telt af van je bezit'
                      : inkomen
                        ? 'Van je jaaropgave: "loon voor de loonheffing", niet je bruto salaris'
                        : null
                }
              />
              {inkomen ? (
                <Geld label="Ingehouden loonheffing" waarde={form.wageTax} onChange={(w) => zet('wageTax', w)} hint="Staat ook op de jaaropgave" />
              ) : box3 ? (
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
          )}

          {inkomen && !zzp && (
            <div className="veld">
              <span className="veld__label" id="post-korting">Loonheffingskorting toegepast</span>
              <div className="keuzes" role="radiogroup" aria-labelledby="post-korting">
                {[[true, 'Ja'], [false, 'Nee'], [null, 'Weet ik niet']].map(([waarde, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={form.taxCredit === waarde} className="keuze" onClick={() => zet('taxCredit', waarde)}>
                    {label}
                  </button>
                ))}
              </div>
              <span className="veld__hint">Staat op de jaaropgave. Mag maar bij één werkgever of uitkering tegelijk.</span>
            </div>
          )}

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

          {form.kind === 'gift' &&
            (gekoppeld ? (
              <p className="veld__hint">ANBI, RSIN en periodiek vul je in bij het contract in Vaste lasten; dan staan ze elk jaar goed.</p>
            ) : (
              <GiftVelden waarden={form} zet={zet} />
            ))}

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
function Geld({ label, waarde, onChange, hint = null, optioneel = true }) {
  return (
    <label className="veld">
      <span className="veld__label">{label} {optioneel && <small>optioneel</small>}</span>
      <span className="invoer-groep">
        <span className="invoer-groep__voor">€</span>
        <input className="invoer cijfers" inputMode="decimal" value={waarde} onChange={(e) => onChange(e.target.value)} placeholder="0,00" />
      </span>
      {hint && <span className="veld__hint">{hint}</span>}
    </label>
  )
}

export default PostSheet
