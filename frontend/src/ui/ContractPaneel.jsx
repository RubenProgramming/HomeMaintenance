import { useState } from 'react'
import { ArchiveBoxIcon, ArrowUturnLeftIcon, PencilSquareIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { beeindigContract, deleteContractDefinitief, herstelContract, updateContract } from '../api'
import { formatDatum, vandaagInput, vanInputDatum } from '../utils/datum'
import { PER, SOORTEN, aandacht, euro, looptijdTekst, naarCenten, termijn } from '../utils/geld'
import Sheet from './Sheet'
import './Formulier.css'
import './ContractPaneel.css'

// Wat je ziet als je op een contract tikt: het bedrag, wanneer je moet opzeggen, de gegevens
// en hoe het bedrag door de tijd veranderde.
// Props: contract, rekening (of null), onBewerk, onGewijzigd(tekst?), onSluit
function ContractPaneel({ contract, rekening, onBewerk, onGewijzigd, onSluit }) {
  const [nieuwBedrag, setNieuwBedrag] = useState(false)
  const [fout, setFout] = useState(null)
  const prijs = contract.currentPrice
  const let_op = aandacht(contract)
  const beeindigd = Boolean(contract.archivedAt)
  const meta = [SOORTEN[contract.kind].label, contract.provider, contract.category].filter(Boolean).join(' · ')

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

  // Een bedrag uit de geschiedenis weghalen (een tikfout); het laatste blijft altijd staan
  function verwijderPrijs(index) {
    const prijzen = contract.prices.filter((_, i) => i !== index)
    return doe(() => updateContract(contract._id, { prices: prijzen }), 'Bedrag verwijderd')
  }

  const gegevens = [
    ['Van rekening', rekening ? `${rekening.name}${rekening.last4 ? ` · •••• ${rekening.last4}` : ''}` : 'Niet gekozen'],
    ['Nummer', contract.reference],
    ['Looptijd', looptijdTekst(contract)],
    ['Begonnen', contract.startDate && formatDatum(contract.startDate)],
    [contract.renewal === 'renews' ? 'Volgende verlenging' : 'Einddatum', contract.nextEnd && formatDatum(contract.nextEnd)],
    ['Opzegtermijn', termijn(contract.noticeEvery, contract.noticeUnit)],
    ['Uiterlijk opzeggen', contract.cancelBy && contract.renewal !== 'monthly' && formatDatum(contract.cancelBy)],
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
      <Sheet titel={contract.name} onSluit={onSluit} focusVeld={false}>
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

            {beeindigd && <p className="contract__let-op contract__let-op--stil">Beëindigd op {formatDatum(contract.archivedAt)}. Telt niet meer mee in je vaste lasten.</p>}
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
                        {p.verschil > 0 ? '+' : ''}
                        {(p.verschil * 100).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}%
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

            {contract.notes && (
              <section>
                <h3 className="contract__kop">Notities</h3>
                <p className="contract__notities">{contract.notes}</p>
              </section>
            )}

            {fout && <p className="formfout">{fout}</p>}

            <div className="contract__acties">
              {beeindigd ? (
                <>
                  <button type="button" className="btn" onClick={() => doe(() => herstelContract(contract._id), `${contract.name} loopt weer`, sluit)}>
                    <ArrowUturnLeftIcon aria-hidden />
                    Terugzetten
                  </button>
                  <button
                    type="button"
                    className="btn btn--stil contract__gevaar"
                    onClick={() => {
                      if (window.confirm(`${contract.name} definitief verwijderen, met alle bedragen${contract.document ? ' en het document' : ''}? Dit kan niet ongedaan worden.`)) {
                        doe(() => deleteContractDefinitief(contract._id), `${contract.name} verwijderd`, sluit)
                      }
                    }}
                  >
                    <TrashIcon aria-hidden />
                    Definitief verwijderen
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn" onClick={onBewerk}>
                    <PencilSquareIcon aria-hidden />
                    Bewerken
                  </button>
                  <button type="button" className="btn btn--stil" onClick={() => doe(() => beeindigContract(contract._id), `${contract.name} beëindigd`, sluit)}>
                    <ArchiveBoxIcon aria-hidden />
                    Opgezegd of beëindigd
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </Sheet>

      {nieuwBedrag && (
        <PrijsSheet
          contract={contract}
          onOpgeslagen={() => onGewijzigd('Nieuw bedrag opgeslagen')}
          onSluit={() => setNieuwBedrag(false)}
        />
      )}
    </>
  )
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
      titel="Nieuw bedrag"
      onSluit={onSluit}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="submit" form="prijs-form" className="btn btn--primair" disabled={bezig}>Opslaan</button>
        </>
      )}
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
          {fout && <p className="formfout">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default ContractPaneel
