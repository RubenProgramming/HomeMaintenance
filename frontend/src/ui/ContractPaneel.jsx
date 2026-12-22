import { lazy, Suspense, useRef, useState } from 'react'
import { ArchiveBoxIcon, ArrowUturnLeftIcon, DocumentArrowUpIcon, DocumentTextIcon, PencilSquareIcon, PlusIcon, SparklesIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import {
  addContractDocument,
  beeindigContract,
  deleteContractDefinitief,
  deleteContractDocument,
  getContractDocumentPdf,
  herstelContract,
  leesContractDocument,
  updateContract,
} from '../api'
import { formatDatum, vandaagInput, vanInputDatum } from '../utils/datum'
import { BELASTING_SOORTEN } from '../utils/belasting'
import { PER, SOORTEN, aandacht, euro, loopt, looptijdTekst, naarCenten, opgezegdPer, procent, termijn } from '../utils/geld'
import DetailPagina from './DetailPagina'
import FormVoet from './FormVoet'
import Sheet from './Sheet'
import VerwijderSheet from './VerwijderSheet'
import Popmenu from './Popmenu'
import './Formulier.css'
import './ContractPaneel.css'
import './ContractSheet.css' // polis__bezig

// pdf.js is groot: pas laden als je een document opent (zelfde lezer als bij handleidingen)
const DocumentLezer = lazy(() => import('./HandleidingLezer'))
const MAX_MB = 30

// Wat je ziet als je op een contract tikt: het bedrag, wanneer je moet opzeggen, de gegevens,
// hoe het bedrag door de tijd veranderde en het document (polis of contract).
// Props: contract, rekening (of null), onBewerk(voorinvulling?), onGewijzigd(tekst?), terug: [adres, naam]
function ContractPaneel({ contract, rekening, onBewerk, onGewijzigd, terug }) {
  const [nieuwBedrag, setNieuwBedrag] = useState(false)
  const [weg, setWeg] = useState(null) // null | 'document' | 'contract': het venster "Verwijderen?"
  const [fout, setFout] = useState(null)
  const [lezer, setLezer] = useState(null) // null of paginanummer
  const [docBezig, setDocBezig] = useState(null) // null | 'upload' | 'lezen'
  const kiezer = useRef(null)
  const doc = contract.document
  const prijs = contract.currentPrice
  const let_op = aandacht(contract)
  const beeindigd = !loopt(contract)
  const opgezegd = opgezegdPer(contract) // opgezegd, maar loopt nog tot die datum
  const [beeindigen, setBeeindigen] = useState(false)
  const meta = [SOORTEN[contract.kind].label, contract.provider, contract.category].filter(Boolean).join(' · ')

  async function doe(actie, tekst) {
    setFout(null)
    try {
      await actie()
      if (tekst) onGewijzigd(tekst)
    } catch (err) {
      setFout(err.message)
    }
  }

  async function kiesDocument(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) return setFout(`Dit bestand is groter dan ${MAX_MB} MB`)
    setDocBezig('upload')
    await doe(() => addContractDocument(contract._id, f), 'Document bewaard')
    setDocBezig(null)
  }

  // Claude leest het document; daarna opent het formulier met de gelezen gegevens ingevuld
  async function uitlezen() {
    setFout(null)
    setDocBezig('lezen')
    try {
      const gelezen = await leesContractDocument(contract._id)
      onBewerk(gelezen)
    } catch (err) {
      setFout(err.message)
    }
    setDocBezig(null)
  }

  // Een bedrag uit de geschiedenis weghalen (een tikfout); het laatste blijft altijd staan
  function verwijderPrijs(index) {
    const prijzen = contract.prices.filter((_, i) => i !== index)
    return doe(async () => {
      await updateContract(contract._id, { prices: prijzen })
      onGewijzigd('Bedrag verwijderd', async () => {
        await updateContract(contract._id, { prices: contract.prices })
        onGewijzigd('Bedrag teruggezet')
      })
    })
  }

  const gegevens = [
    ['Van rekening', rekening ? `${rekening.name}${rekening.last4 ? ` · •••• ${rekening.last4}` : ''}` : 'Niet gekozen'],
    ['Nummer', contract.reference],
    ['Looptijd', looptijdTekst(contract)],
    ['Begonnen', contract.startDate && formatDatum(contract.startDate)],
    [
      'Belasting',
      contract.taxKind &&
        [
          `Telt mee bij ${BELASTING_SOORTEN[contract.taxKind].label.toLowerCase()}`,
          contract.taxKind === 'gift' && contract.taxPeriodic && 'periodiek',
          contract.taxKind === 'gift' && contract.taxGift?.anbi === false && 'geen ANBI',
        ].filter(Boolean).join(', '),
    ],
    // Opgezegd of beëindigd: verlengen en opzeggen speelt niet meer
    ...(contract.archivedAt
      ? [[beeindigd ? 'Beëindigd per' : 'Opgezegd per', formatDatum(contract.archivedAt)]]
      : [
          [contract.renewal === 'renews' ? 'Volgende verlenging' : 'Einddatum', contract.nextEnd && formatDatum(contract.nextEnd)],
          ['Opzegtermijn', termijn(contract.noticeEvery, contract.noticeUnit)],
          ['Uiterlijk opzeggen', contract.cancelBy && contract.renewal !== 'monthly' && formatDatum(contract.cancelBy)],
        ]),
  ].filter(([, waarde]) => waarde)

  // Welke regel nu geldt (de backend kiest hem, zie lasten.huidige_prijs)
  const nuIndex = contract.prices.findIndex((p) => p.since === prijs?.since && p.amount === prijs?.amount && p.per === prijs?.per)

  // Nieuwste bovenaan, met het verschil ten opzichte van het bedrag ervoor (omgerekend per maand)
  const geschiedenis = contract.prices
    .map((p, index) => ({ ...p, index, maand: p.amount / PER[p.per].maanden }))
    .map((p, i, lijst) => ({ ...p, verschil: i > 0 && lijst[i - 1].maand ? p.maand / lijst[i - 1].maand - 1 : null }))
    .reverse()

  return (
    <>
      <DetailPagina titel={contract.name} terug={terug}>
        {({ sluit }) => (
          <div className="contract">
            {meta && <p className="contract__meta">{meta}</p>}

            <section className="contract__bedrag">
              <span className="contract__bedrag-groot serif cijfers">{euro(prijs?.amount)}</span>
              <span className="contract__bedrag-per">{prijs && PER[prijs.per].label}</span>
              {prijs && prijs.per !== 'month' && (
                <span className="contract__bedrag-maand cijfers">Dat is {euro(contract.monthly)} per maand</span>
              )}
              {prijs && prijs.per === 'month' && (
                <span className="contract__bedrag-maand cijfers">{euro(prijs.amount * 12)} per jaar</span>
              )}
            </section>

            {beeindigd && <p className="contract__let-op contract__let-op--stil">Beëindigd per {formatDatum(contract.archivedAt)}. Telt niet meer mee in je vaste lasten.</p>}
            {opgezegd && (
              <p className="contract__let-op contract__let-op--stil">
                <strong>Opgezegd per {formatDatum(opgezegd)}.</strong> Tot dan telt het nog mee; daarna staat het bij beëindigd.
              </p>
            )}
            {let_op && (
              <p className={`contract__let-op contract__let-op--${let_op.toon}`}>
                <strong>{let_op.tekst}</strong>
                {let_op.tekst !== 'Afgelopen' && <> · uiterlijk {formatDatum(let_op.datum)}</>}
                {let_op.tekst === 'Afgelopen' && <> op {formatDatum(let_op.datum)}. Opgezegd of verlengd? Pas de einddatum aan of beëindig het contract.</>}
              </p>
            )}

            <dl className="contract__gegevens">
              {gegevens.map(([label, waarde]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{waarde}</dd>
                </div>
              ))}
            </dl>

            <section aria-labelledby="kop-bedragen">
              <div className="contract__kop">
                <h3 id="kop-bedragen">Bedragen</h3>
                {!beeindigd && (
                  <button type="button" className="btn btn--stil" onClick={() => setNieuwBedrag(true)}>
                    <PlusIcon aria-hidden />
                    Nieuw bedrag
                  </button>
                )}
              </div>
              <ul className="contract__prijzen">
                {geschiedenis.map((p) => (
                  <li key={`${p.since}-${p.index}`} className={p.index === nuIndex ? 'contract__prijs--nu' : undefined}>
                    <span className="contract__prijs-datum">vanaf {formatDatum(p.since)}</span>
                    <span className="contract__prijs-bedrag cijfers">
                      {euro(p.amount)} <small>{PER[p.per].kort}</small>
                    </span>
                    {p.verschil != null && Math.abs(p.verschil) >= 0.005 && (
                      <span className={`contract__prijs-verschil cijfers ${p.verschil > 0 ? 'contract__prijs-verschil--op' : ''}`}>
                        {procent(p.verschil)}
                      </span>
                    )}
                    {contract.prices.length > 1 && !beeindigd && (
                      <button type="button" className="btn btn--stil btn--icoon contract__prijs-weg" onClick={() => verwijderPrijs(p.index)} aria-label={`Bedrag vanaf ${formatDatum(p.since)} verwijderen`}>
                        <XMarkIcon aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="kop-document">
              <h3 id="kop-document" className="contract__kop">Document</h3>
              <input ref={kiezer} type="file" accept="application/pdf,.pdf" hidden onChange={kiesDocument} />
              {doc ? (
                <div className="contract__document">
                  <button type="button" className="contract__document-naam" onClick={() => setLezer(suggestiePagina(doc) ?? 1)}>
                    <DocumentTextIcon aria-hidden />
                    <span>
                      <strong>{doc.filename}</strong>
                      <span className="zwak-tekst cijfers">
                        {doc.pages} {doc.pages === 1 ? 'pagina' : "pagina's"} · {formatDatum(doc.uploadedAt)}
                      </span>
                    </span>
                  </button>
                  {!beeindigd && (
                    <button type="button" className="btn" onClick={uitlezen} disabled={docBezig !== null}>
                      <SparklesIcon aria-hidden className={docBezig === 'lezen' ? 'polis__bezig' : undefined} />
                      {docBezig === 'lezen' ? 'Claude leest…' : 'Gegevens uitlezen'}
                    </button>
                  )}
                  <Popmenu
                    label="Acties voor het document"
                    items={[
                      { label: 'Vervangen', icoon: DocumentArrowUpIcon, onKies: () => kiezer.current?.click() },
                      {
                        label: 'Verwijderen',
                        icoon: TrashIcon,
                        onKies: () => setWeg('document'),
                      },
                    ]}
                  />
                </div>
              ) : (
                <button type="button" className="btn contract__document-nieuw" onClick={() => kiezer.current?.click()} disabled={docBezig !== null}>
                  <DocumentArrowUpIcon aria-hidden />
                  {docBezig === 'upload' ? 'Bewaren…' : 'Polis of contract toevoegen (PDF)'}
                </button>
              )}
            </section>

            {contract.notes && (
              <section>
                <h3 className="contract__kop">Notities</h3>
                <p className="contract__notities">{contract.notes}</p>
              </section>
            )}

            {fout && <p className="formfout" role="alert">{fout}</p>}

            <div className="contract__acties">
              {beeindigd ? (
                <>
                  <button type="button" className="btn" onClick={() => doe(async () => {
                    await herstelContract(contract._id)
                    sluit(`${contract.name} loopt weer`)
                  })}>
                    <ArrowUturnLeftIcon aria-hidden />
                    Terugzetten
                  </button>
                  <button
                    type="button"
                    className="btn btn--weg"
                    onClick={() => setWeg('contract')}
                  >
                    <TrashIcon aria-hidden />
                    Definitief verwijderen
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn" onClick={() => onBewerk()}>
                    <PencilSquareIcon aria-hidden />
                    Bewerken
                  </button>
                  <button type="button" className="btn btn--stil" onClick={() => setBeeindigen(true)}>
                    <ArchiveBoxIcon aria-hidden />
                    {opgezegd ? 'Datum aanpassen' : 'Opgezegd of beëindigd'}
                  </button>
                  {opgezegd && (
                    <button type="button" className="btn btn--stil" onClick={() => doe(() => herstelContract(contract._id), `${contract.name} loopt weer door`)}>
                      <ArrowUturnLeftIcon aria-hidden />
                      Toch niet opgezegd
                    </button>
                  )}
                </>
              )}
            </div>
            {weg === 'document' && (
              <VerwijderSheet
                titel="Document verwijderen?"
                actie={() => deleteContractDocument(contract._id)}
                onVerwijderd={() => onGewijzigd('Document verwijderd')}
                onSluit={() => setWeg(null)}
              >
                <strong>{doc?.filename}</strong> verdwijnt definitief. Het contract zelf blijft staan.
              </VerwijderSheet>
            )}
            {weg === 'contract' && (
              <VerwijderSheet
                titel="Definitief verwijderen?"
                actie={() => deleteContractDefinitief(contract._id)}
                onVerwijderd={() => sluit(`${contract.name} verwijderd`)}
                onSluit={() => setWeg(null)}
                tip="In het jaaroverzicht tellen de kosten van eerder dan ook niet meer mee."
              >
                <strong>{contract.name}</strong> verdwijnt definitief, met alle bedragen{doc && ' en het document'}.
              </VerwijderSheet>
            )}
          </div>
        )}
      </DetailPagina>

      {lezer && (
        <Suspense fallback={null}>
          <DocumentLezer
            bron={{ sleutel: `contract-${doc?.fileId}`, laad: () => getContractDocumentPdf(contract._id) }}
            titel={contract.name}
            pagina={lezer}
            onSluit={() => setLezer(null)}
          />
        </Suspense>
      )}

      {beeindigen && (
        <BeeindigSheet
          contract={contract}
          onBeeindigd={(tekst) => onGewijzigd(tekst)}
          onSluit={() => setBeeindigen(false)}
        />
      )}

      {nieuwBedrag && (
        <PrijsSheet
          contract={contract}
          onOpgeslagen={() => onGewijzigd('Bedrag toegevoegd')}
          onSluit={() => setNieuwBedrag(false)}
        />
      )}
    </>
  )
}

// Opgezegd of beëindigd: per welke datum? Voorstellen: vandaag, of de einddatum als die nog komt.
// Een latere datum mag: tot dan telt het contract nog mee (december betaal je nog).
const ANDERE_DATUM = 'anders'

function BeeindigSheet({ contract, onBeeindigd, onSluit }) {
  const einde = contract.nextEnd && contract.nextEnd.slice(0, 10) > vandaagInput() ? contract.nextEnd.slice(0, 10) : null
  const [per, setPer] = useState(opgezegdPer(contract)?.slice(0, 10) ?? einde ?? vandaagInput())
  const [fout, setFout] = useState(null)
  const [bezig, setBezig] = useState(false)
  const [keuze, setKeuze] = useState(per === einde || per === vandaagInput() ? per : ANDERE_DATUM)
  const inToekomst = per > vandaagInput()

  function kies(waarde) {
    setKeuze(waarde)
    if (waarde !== ANDERE_DATUM) setPer(waarde)
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    setBezig(true)
    try {
      await beeindigContract(contract._id, vanInputDatum(per))
      onBeeindigd(inToekomst ? `${contract.name} opgezegd per ${formatDatum(vanInputDatum(per))}` : `${contract.name} beëindigd`)
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel="Opgezegd of beëindigd"
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="beeindig-form" knop={inToekomst ? 'Opgezegd' : 'Beëindigen'} bezig={bezig} uit={!per} />}
    >
      {({ sluit }) => (
        <form id="beeindig-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {einde && (
            <label className="veld">
              <span className="veld__label">Beëindigd per</span>
              <select className="invoer" value={keuze} onChange={(e) => kies(e.target.value)}>
                <option value={einde}>De einddatum ({formatDatum(einde)})</option>
                <option value={vandaagInput()}>Vandaag</option>
                <option value={ANDERE_DATUM}>Andere datum</option>
              </select>
            </label>
          )}
          <label className="veld">
            {(!einde || keuze === ANDERE_DATUM) && (
              <>
                <span className="veld__label">{einde ? 'Datum' : 'Beëindigd per'}</span>
                <input className="invoer" type="date" value={per} onChange={(e) => setPer(e.target.value)} required />
              </>
            )}
            <span className="veld__hint">
              {inToekomst
                ? 'Tot deze datum telt het contract nog mee in je vaste lasten. Een opzegmelding krijg je niet meer.'
                : 'Vanaf deze datum telt het niet meer mee. In het jaaroverzicht blijven de kosten van daarvoor staan.'}
            </span>
          </label>
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

// Waar het bedrag of de looptijd staat (als Claude het document al las)
function suggestiePagina(doc) {
  return doc?.suggestions?.page ?? null
}

// Nieuw bedrag vanaf een datum (premie omhoog, nieuw tarief). Het oude blijft in de geschiedenis.
function PrijsSheet({ contract, onOpgeslagen, onSluit }) {
  const huidig = contract.currentPrice
  const [bedrag, setBedrag] = useState('')
  const [per, setPer] = useState(huidig?.per ?? 'month')
  const [vanaf, setVanaf] = useState(vandaagInput())
  const [fout, setFout] = useState(null)
  const [bezig, setBezig] = useState(false)

  async function opslaan(e, sluit) {
    e.preventDefault()
    const centen = naarCenten(bedrag)
    if (centen == null) return setFout('Vul een bedrag in, bijvoorbeeld 42,50.')
    setBezig(true)
    // Zelfde ingangsdatum als een bestaand bedrag? Dan vervangt het nieuwe dat.
    const datum = vanInputDatum(vanaf)
    const prijzen = [...contract.prices.filter((p) => p.since.slice(0, 10) !== vanaf), { amount: centen, per, since: datum }]
    try {
      await updateContract(contract._id, { prices: prijzen })
      onOpgeslagen()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel="Nieuw bedrag toevoegen"
      onSluit={onSluit}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="prijs-form" knop="Toevoegen" bezig={bezig} />}
    >
      {({ sluit }) => (
        <form id="prijs-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          <p className="gedempt-tekst">
            Nu: {euro(huidig?.amount)} {huidig && PER[huidig.per].label}. Het oude bedrag blijft bewaard, zodat je ziet hoe het verandert.
          </p>
          <div className="velden__rij">
            <label className="veld">
              <span className="veld__label">Nieuw bedrag</span>
              <span className="invoer-groep">
                <span className="invoer-groep__voor">€</span>
                <input className="invoer cijfers" inputMode="decimal" value={bedrag} onChange={(e) => setBedrag(e.target.value)} required placeholder="0,00" />
              </span>
            </label>
            <label className="veld">
              <span className="veld__label">Hoe vaak</span>
              <select className="invoer" value={per} onChange={(e) => setPer(e.target.value)}>
                {Object.entries(PER).map(([waarde, { label }]) => <option key={waarde} value={waarde}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className="veld">
            <span className="veld__label">Geldt vanaf</span>
            <input className="invoer" type="date" value={vanaf} onChange={(e) => setVanaf(e.target.value)} required />
          </label>
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default ContractPaneel
