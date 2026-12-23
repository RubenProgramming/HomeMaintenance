import { useRef, useState } from 'react'
import { DocumentArrowUpIcon, SparklesIcon } from '@heroicons/react/20/solid'
import { getLabels } from '../../api'
import { addContractDocument, createContract, leesPolis, updateContract } from './api'
import { createRekening, getRekeningen } from '../vermogen/api'
import { useApi } from '../../hooks/useApi'
import { formatDatum, naarInputDatum, vandaagInput, vanInputDatum } from '../../utils/datum'
import { PER, SOORTEN, euro, naarCenten, naarInvoer } from '../../utils/geld'
import { BELASTING_SOORTEN, giftNaarForm, giftUitForm } from '../aangifte/regels'
import GiftVelden from '../aangifte/GiftVelden'
import DatumVeld from '../../ui/DatumVeld'
import GeldVeld from '../../ui/GeldVeld'
import Info from '../../ui/Info'
import KeuzeVeld from '../../ui/KeuzeVeld'
import MeerDetails from '../../ui/MeerDetails'
import FormVoet from '../../ui/FormVoet'
import Sheet from '../../ui/Sheet'
import '../../ui/Formulier.css'
import '../../ui/ContractSheet.css'

const NIEUWE_REKENING = '__nieuw'
const MAX_MB = 30

const LOOPTIJDEN = [
  { waarde: 'monthly', label: 'Per maand opzegbaar' },
  { waarde: 'renews', label: 'Stilzwijgend verlengd' },
  { waarde: 'ends', label: 'Stopt op einddatum' },
]

// Gangbare opzegtermijnen; de rest via "Anders…"
const OPZEGTERMIJNEN = [
  { label: '1 maand', every: 1, unit: 'months' },
  { label: '2 maanden', every: 2, unit: 'months' },
  { label: '3 maanden', every: 3, unit: 'months' },
]
const ANDERS = '__anders'

// 1 → "1 jaar", 6 maanden → "6 maanden"
const duur = (n, unit) => `${n} ${unit === 'years' ? 'jaar' : n === 1 ? 'maand' : 'maanden'}`

// Categorie → soort, als je de soort nog niet zelf koos ("Verzekeringen" → Verzekering)
function soortBijCategorie(categorie) {
  const c = categorie.toLowerCase()
  if (c.includes('verzeker')) return 'insurance'
  if (c.includes('abonnement') || c.includes('streaming')) return 'subscription'
  return null
}

// Formuliervelden uit een contract en/of wat Claude uit het document las (dat laatste wint)
function velden(contract, gelezen) {
  const bron = { ...(contract ?? {}), ...Object.fromEntries(Object.entries(gelezen ?? {}).filter(([, v]) => v != null)) }
  const prijs = gelezen?.prices?.[0]
  return {
    kind: bron.kind ?? 'contract',
    name: bron.name ?? '',
    category: bron.category ?? '',
    provider: bron.provider ?? '',
    reference: bron.reference ?? '',
    accountId: contract?.accountId ?? '',
    nieuweRekening: '',
    bedrag: naarInvoer(prijs?.amount),
    per: prijs?.per ?? 'month',
    vanaf: naarInputDatum(prijs?.since) || naarInputDatum(bron.startDate) || vandaagInput(),
    startDate: naarInputDatum(bron.startDate),
    endDate: naarInputDatum(bron.endDate),
    renewal: bron.renewal ?? 'monthly',
    renewEvery: bron.renewEvery ?? 1,
    renewUnit: bron.renewUnit ?? 'years',
    noticeEvery: bron.noticeEvery ?? '',
    noticeUnit: bron.noticeUnit ?? 'months',
    notes: bron.notes ?? '',
    taxKind: contract?.taxKind ?? '',
    ...giftNaarForm(contract?.taxGift, contract?.taxPeriodic), // bij giften
  }
}

// Contract, verzekering of abonnement toevoegen (contract = null) of bewerken.
// Verplicht: soort, naam en (bij nieuw) een bedrag. De rest vul je aan wanneer je het weet.
// - Nieuw: kies bovenaan de polis (PDF), dan vult Claude het formulier in. Het document wordt
//   bij het opslaan bij het contract bewaard.
// - Bewerken: het bedrag staat er niet in; een nieuw bedrag voeg je toe in het contractpaneel,
//   zodat de geschiedenis bewaard blijft. Komt dit formulier van "Gegevens uit document" en staat
//   daar een ander bedrag in, dan kun je dat hier als nieuw bedrag toevoegen.
// - voorinvulling: wat Claude uit het bewaarde document las (bij bewerken)
// - onOpgeslagen(contract)
function ContractSheet({ contract = null, voorinvulling = null, onOpgeslagen, onSluit }) {
  const nieuw = contract === null
  const [form, setForm] = useState(() => velden(contract, voorinvulling))
  const [bestand, setBestand] = useState(null) // PDF om na het opslaan te bewaren (alleen bij nieuw)
  const [lezen, setLezen] = useState(null) // null | 'bezig' | { klaar: true, pagina } | { fout }
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)
  // Soort zelf gekozen (of bij bewerken al bekend)? Dan past de categorie hem niet meer aan.
  const [soortZelf, setSoortZelf] = useState(!nieuw)
  // Verlenging: standaard "1 jaar" als tekst; een andere waarde toont meteen de velden
  const [verlengingWijzigen, setVerlengingWijzigen] = useState(
    () => !(Number(form.renewEvery || 1) === 1 && form.renewUnit === 'years'),
  )
  const [opzegAnders, setOpzegAnders] = useState(false)
  const opzegPreset = OPZEGTERMIJNEN.find((o) => Number(form.noticeEvery) === o.every && form.noticeUnit === o.unit)
  const opzegKeuze = opzegAnders || (form.noticeEvery && !opzegPreset) ? ANDERS : (opzegPreset?.label ?? '')

  // Bij bewerken: staat er in het document een ander bedrag dan nu? Dan aanbieden om het toe te voegen.
  const docPrijs = !nieuw && voorinvulling?.prices?.[0]
  const huidig = contract?.currentPrice
  const anderBedrag = docPrijs && (!huidig || docPrijs.amount !== huidig.amount || docPrijs.per !== huidig.per)
  const [bedragOvernemen, setBedragOvernemen] = useState(Boolean(anderBedrag))

  const { data: lijsten } = useApi(
    () => Promise.all([getRekeningen(), getLabels('contract-categories')]).then(([rekeningen, categorieen]) => ({ rekeningen, categorieen })),
    null,
    { bewaar: 'contract-formulier:categorieen' },
  )
  const rekeningen = lijsten?.rekeningen ?? []
  // Categorieën zoals je ze in Instellingen beheert (een nieuwe naam typen mag ook: die komt erbij)
  const categorieen = (lijsten?.categorieen ?? []).map((c) => c.name)

  function zet(veld, waarde) {
    setForm((f) => ({ ...f, [veld]: waarde }))
  }
  const wijzig = (e) => zet(e.target.name, e.target.value)

  function kiesCategorie(category) {
    const soort = soortBijCategorie(category)
    setForm((f) => ({ ...f, category, kind: !soortZelf && soort ? soort : f.kind }))
  }

  function kiesOpzeg(waarde) {
    setOpzegAnders(waarde === ANDERS)
    if (waarde === ANDERS) return
    const o = OPZEGTERMIJNEN.find((x) => x.label === waarde)
    setForm((f) => ({ ...f, noticeEvery: o ? o.every : '', noticeUnit: o ? o.unit : 'months' }))
  }

  async function kiesPolis(e) {
    const f = e.target.files?.[0]
    e.target.value = '' // zelfde bestand nog eens kiezen moet ook kunnen
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) return setLezen({ fout: `Dit bestand is groter dan ${MAX_MB} MB` })
    setBestand(f)
    setLezen('bezig')
    try {
      const gelezen = await leesPolis(f)
      // Rekening en wat je zelf al typte over een rekening blijven staan
      setForm((oud) => ({ ...velden(null, gelezen), accountId: oud.accountId, nieuweRekening: oud.nieuweRekening }))
      setLezen({ klaar: true, pagina: gelezen.page })
    } catch (err) {
      setLezen({ fout: err.message })
    }
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    setFout(null)
    const centen = naarCenten(form.bedrag)
    if (nieuw && centen == null) return setFout('Vul een bedrag in, bijvoorbeeld 42,50.')
    if (form.renewal !== 'monthly' && !form.endDate) return setFout('Vul de einddatum in, of kies "Per maand opzegbaar".')
    setBezig(true)
    try {
      let accountId = form.accountId || null
      if (accountId === NIEUWE_REKENING) {
        if (!form.nieuweRekening.trim()) throw new Error('Geef de nieuwe rekening een naam.')
        accountId = (await createRekening({ name: form.nieuweRekening.trim() }))._id
      }
      const opzeg = Number(form.noticeEvery) || null
      const gegevens = {
        kind: form.kind,
        name: form.name.trim(),
        category: form.category.trim() || null,
        provider: form.provider.trim() || null,
        reference: form.reference.trim() || null,
        accountId,
        startDate: vanInputDatum(form.startDate),
        endDate: form.renewal === 'monthly' ? null : vanInputDatum(form.endDate),
        renewal: form.renewal,
        renewEvery: form.renewal === 'renews' ? Number(form.renewEvery) || 1 : null,
        renewUnit: form.renewal === 'renews' ? form.renewUnit : null,
        noticeEvery: opzeg,
        noticeUnit: opzeg ? form.noticeUnit : null,
        notes: form.notes.trim() || null,
        taxKind: form.taxKind || null,
        taxPeriodic: form.taxKind === 'gift' && form.periodic,
        taxGift: form.taxKind === 'gift' ? giftUitForm(form) : null,
      }
      if (nieuw) gegevens.prices = [{ amount: centen, per: form.per, since: vanInputDatum(form.vanaf) }]
      if (!nieuw && anderBedrag && bedragOvernemen) {
        const since = docPrijs.since ?? `${vandaagInput()}T00:00:00Z`
        gegevens.prices = [...contract.prices.filter((p) => p.since.slice(0, 10) !== since.slice(0, 10)), { ...docPrijs, since }]
      }
      let resultaat = nieuw ? await createContract(gegevens) : await updateContract(contract._id, gegevens)
      // Het document pas bewaren als het contract er is. Mislukt dat, dan staat het contract er wel.
      if (nieuw && bestand) {
        try {
          resultaat = await addContractDocument(resultaat._id, bestand)
        } catch {
          // Het contract is opgeslagen; het document kun je later in het contractpaneel nog toevoegen
        }
      }
      onOpgeslagen?.(resultaat)
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel={nieuw ? 'Contract of abonnement toevoegen' : `${SOORTEN[form.kind].label} bewerken`}
      onSluit={onSluit}
      focusVeld={!nieuw}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="contract-form" knop={nieuw ? 'Toevoegen' : 'Opslaan'} bezig={bezig} uit={lezen === 'bezig'} />}
    >
      {({ sluit }) => (
        <form id="contract-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {nieuw && (
            <div className={`polis ${lezen?.fout ? 'polis--fout' : ''}`}>
              <input ref={kiezer} type="file" accept="application/pdf,.pdf" hidden onChange={kiesPolis} />
              {lezen === 'bezig' ? (
                <p className="polis__tekst">
                  <SparklesIcon aria-hidden className="polis__bezig" />
                  Claude leest {bestand?.name}… <span className="zwak-tekst">dit duurt zo'n halve minuut</span>
                </p>
              ) : lezen?.klaar ? (
                <p className="polis__tekst">
                  <SparklesIcon aria-hidden />
                  <span>
                    Ingevuld uit <strong>{bestand.name}</strong>{lezen.pagina ? ` (zie pagina ${lezen.pagina})` : ''}. Controleer de gegevens;
                    het document wordt bij het contract bewaard.
                  </span>
                </p>
              ) : (
                <>
                  <p className="polis__tekst">
                    <DocumentArrowUpIcon aria-hidden />
                    <span>
                      {lezen?.fout ? (
                        <>
                          {lezen.fout}. {bestand && 'Vul het zelf in; het document wordt wel bij het contract bewaard.'}
                        </>
                      ) : (
                        <>Heb je de polis of het contract als PDF? Dan vult Claude dit formulier voor je in.</>
                      )}
                    </span>
                  </p>
                  <button type="button" className="btn" onClick={() => kiezer.current?.click()}>
                    {bestand ? 'Ander document' : 'Kies PDF'}
                  </button>
                </>
              )}
            </div>
          )}

          <label className="veld">
            <span className="veld__label">Naam</span>
            <input className="invoer" name="name" value={form.name} onChange={wijzig} required maxLength={80} placeholder="Bijv. Zorgverzekering" />
          </label>
          <label className="veld">
            <span className="veld__label">Aanbieder</span>
            <input className="invoer" name="provider" value={form.provider} onChange={wijzig} maxLength={80} placeholder="Bijv. Vattenfall" />
          </label>
          <KeuzeVeld label="Categorie" opties={categorieen} waarde={form.category} onChange={kiesCategorie} />

          {nieuw && (
            <>
              <div className="bedrag-rij">
                <GeldVeld
                  label="Bedrag"
                  waarde={form.bedrag}
                  onChange={(w) => zet('bedrag', w)}
                  required
                  hint="Gaat het bedrag later omhoog? Dat voeg je daarna toe als nieuw bedrag; de oude blijven bewaard."
                />
                <select className="invoer" name="per" value={form.per} onChange={wijzig} aria-label="Hoe vaak">
                  {Object.entries(PER).map(([waarde, { label }]) => <option key={waarde} value={waarde}>{label}</option>)}
                </select>
              </div>
              <DatumVeld label="Geldt vanaf" waarde={form.vanaf} onChange={(w) => zet('vanaf', w)} />
            </>
          )}

          {anderBedrag && (
            <label className="overnemen">
              <input type="checkbox" checked={bedragOvernemen} onChange={(e) => setBedragOvernemen(e.target.checked)} />
              <span>
                Bedrag uit het document toevoegen: <strong className="cijfers">{euro(docPrijs.amount)} {PER[docPrijs.per].label}</strong>
                {docPrijs.since && ` vanaf ${formatDatum(docPrijs.since)}`}. Nu: {huidig ? `${euro(huidig.amount)} ${PER[huidig.per].label}` : 'geen'}.
              </span>
            </label>
          )}

          <fieldset className="veldgroep">
            <legend className="veldgroep__titel">Looptijd</legend>
            <label className="veld">
              <span className="veld__label">Hoe loopt het af?</span>
              <select className="invoer" name="renewal" value={form.renewal} onChange={wijzig}>
                {LOOPTIJDEN.map(({ waarde, label }) => <option key={waarde} value={waarde}>{label}</option>)}
              </select>
            </label>
            {form.renewal !== 'monthly' && (
              <label className="veld">
                <span className="veld__label">Einddatum</span>
                <input className="invoer" type="date" name="endDate" value={form.endDate} onChange={wijzig} required />
              </label>
            )}
            {form.renewal === 'renews' &&
              (verlengingWijzigen ? (
                <div className="veld">
                  <span className="veld__label">Verlengd met</span>
                  <div className="interval">
                    <input className="invoer cijfers" type="number" min="1" max="120" name="renewEvery" value={form.renewEvery} onChange={wijzig} aria-label="Aantal" />
                    <select className="invoer" name="renewUnit" value={form.renewUnit} onChange={wijzig} aria-label="Eenheid">
                      <option value="months">maanden</option>
                      <option value="years">jaar</option>
                    </select>
                  </div>
                </div>
              ) : (
                <p className="datum-veld">
                  <span>Wordt steeds met {duur(Number(form.renewEvery) || 1, form.renewUnit)} verlengd</span>
                  <button type="button" className="link-knop" onClick={() => setVerlengingWijzigen(true)}>wijzig</button>
                </p>
              ))}
            {form.renewal !== 'monthly' && (
              <div className="veld">
                <span className="veld__label">
                  Opzegtermijn <Info>Twee weken vóór de laatste dag om op te zeggen krijg je een melding.</Info>
                </span>
                <select className="invoer" value={opzegKeuze} onChange={(e) => kiesOpzeg(e.target.value)} aria-label="Opzegtermijn">
                  <option value="">Weet ik niet</option>
                  {OPZEGTERMIJNEN.map((o) => <option key={o.label} value={o.label}>{o.label}</option>)}
                  <option value={ANDERS}>Anders…</option>
                </select>
                {opzegKeuze === ANDERS && (
                  <div className="interval">
                    <input className="invoer cijfers" type="number" min="1" max="365" name="noticeEvery" value={form.noticeEvery} onChange={wijzig} placeholder="–" aria-label="Aantal" />
                    <select className="invoer" name="noticeUnit" value={form.noticeUnit} onChange={wijzig} aria-label="Eenheid">
                      <option value="days">dagen</option>
                      <option value="weeks">weken</option>
                      <option value="months">maanden</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </fieldset>

          {/* Heeft Claude een document gelezen, dan staat alles open om te controleren (key: opnieuw beginnen) */}
          <MeerDetails
            key={lezen?.klaar ? 'gelezen' : 'leeg'}
            samenvatting="rekening, startdatum, notities"
            open={Boolean(lezen?.klaar) || !nieuw}
          >
            <div className="velden__rij">
              <label className="veld">
                <span className="veld__label">Soort</span>
                <select
                  className="invoer"
                  value={form.kind}
                  onChange={(e) => {
                    setSoortZelf(true)
                    zet('kind', e.target.value)
                  }}
                >
                  {Object.entries(SOORTEN).map(([waarde, { label }]) => <option key={waarde} value={waarde}>{label}</option>)}
                </select>
              </label>
              <label className="veld">
                <span className="veld__label">Startdatum</span>
                <input className="invoer" type="date" name="startDate" value={form.startDate} onChange={wijzig} />
              </label>
            </div>
            <label className="veld">
              <span className="veld__label">Van rekening</span>
              <select className="invoer" name="accountId" value={form.accountId} onChange={wijzig}>
                <option value="">Geen rekening gekozen</option>
                {rekeningen.map((r) => (
                  <option key={r._id} value={r._id}>{r.name}{r.last4 ? ` (•••• ${r.last4})` : ''}</option>
                ))}
                {/* Van je huisgenoot, en niet met jou gedeeld: laten staan wat er staat */}
                {contract?.accountId && lijsten && !rekeningen.some((r) => r._id === contract.accountId) && (
                  <option value={contract.accountId}>Rekening die je niet kunt zien</option>
                )}
                <option value={NIEUWE_REKENING}>+ Nieuwe rekening…</option>
              </select>
            </label>
            {form.accountId === NIEUWE_REKENING && (
              <label className="veld">
                <span className="veld__label">Naam van de rekening</span>
                <input className="invoer" name="nieuweRekening" value={form.nieuweRekening} onChange={wijzig} maxLength={60} placeholder="Bijv. Gezamenlijke rekening" autoFocus />
              </label>
            )}
            <label className="veld">
              <span className="veld__label">Polis-, klant- of contractnummer</span>
              <input className="invoer" name="reference" value={form.reference} onChange={wijzig} maxLength={80} />
            </label>
            {/* Bijv. een lijfrente of periodieke gift: het jaarbedrag komt dan vanzelf bij Belasting */}
            <label className="veld">
              <span className="veld__label">Telt mee voor de belasting</span>
              <select className="invoer" name="taxKind" value={form.taxKind} onChange={wijzig}>
                <option value="">Nee</option>
                {Object.entries(BELASTING_SOORTEN).filter(([id]) => id !== 'income').map(([id, { label }]) => (
                  <option key={id} value={id}>Ja, bij {label.toLowerCase()}</option>
                ))}
              </select>
              {form.taxKind && <span className="veld__hint">Wat je per jaar betaalt, staat vanzelf bij Belasting. Daar voeg je de jaaropgave of het betaalbewijs toe.</span>}
            </label>
            {form.taxKind === 'gift' && <GiftVelden waarden={form} zet={(veld, waarde) => setForm((f) => ({ ...f, [veld]: waarde }))} />}
            <label className="veld">
              <span className="veld__label">Notities</span>
              <textarea className="invoer" name="notes" value={form.notes} onChange={wijzig} maxLength={4000} placeholder="Bijv. wat er gedekt is, of het eigen risico" />
            </label>
          </MeerDetails>

          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default ContractSheet
