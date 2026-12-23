import { useContext, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { BanknotesIcon, PlusIcon } from '@heroicons/react/24/outline'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid'
import { getContracten } from './api'
import { getRekeningen } from '../vermogen/api'
import { useApi } from '../../hooks/useApi'
import { useMelding } from '../../hooks/useMelding'
import { AppContext } from '../../ui/appContext'
import { formatDatum } from '../../utils/datum'
import { PER, SOORTEN, aandacht, euro, groepVan, loopt, maandoverzicht, opgezegdPer } from '../../utils/geld'
import FinKop from '../../ui/FinKop'
import { GrootBedrag } from '../../ui/FinTegel'
import ContractPaneel from './ContractPaneel'
import ContractSheet from './ContractSheet'
import Melding from '../../ui/Melding'
import Info from '../../ui/Info'
import Rij, { GroepKop, Label } from '../../ui/Rij'
import VanWie from '../../ui/VanWie'
import { LijstFout, LijstLaden, LijstLeeg } from '../../ui/LijstStatus'
import '../../ui/Welkom.css'
import './VasteLasten.css'

const WEERGAVEN = [
  { id: 'overzicht', label: 'Per categorie' },
  { id: 'rekeningen', label: 'Per rekening' },
  { id: 'maand', label: 'Per maand' },
  { id: 'letop', label: 'Let op' },
]

const som = (contracten) => contracten.reduce((t, c) => t + c.monthly, 0)

// Vaste lasten: contracten, verzekeringen en abonnementen.
// - bovenaan wat je in totaal per maand en per jaar kwijt bent
// - per categorie (een kop met totaal zodra er meer dan één contract in zit) of per rekening, of per maand
//   (wat er in elke maand van het jaar echt afgaat)
// - "let op": alleen wat aandacht vraagt (opzegdeadline nadert, of afgelopen)
// - beëindigd ingeklapt onderaan; tik op een contract voor de eigen pagina
// Bedragen die per kwartaal of jaar gaan, rekent de backend om naar per maand (monthly).
function useLasten() {
  const { versie } = useContext(AppContext)
  return useApi(
    () => Promise.all([getContracten(true), getRekeningen()]).then(([contracten, rekeningen]) => ({ contracten, rekeningen })),
    versie,
    { bewaar: 'lasten' },
  )
}

function VasteLasten() {
  const { data, traag, fout, herlaad } = useLasten()
  const { melding, toon, sluit, ongedaan } = useMelding()
  const [params, setParams] = useSearchParams()
  const gekozen = WEERGAVEN.some((w) => w.id === params.get('weergave')) ? params.get('weergave') : 'overzicht'
  const [formulier, setFormulier] = useState(false)
  const [toonBeeindigd, setToonBeeindigd] = useState(false)

  const kop = <FinKop titel="Vaste lasten" terug={['/financien', 'Mijn financiën']} toevoegen={{ label: 'Contract toevoegen', onKies: () => setFormulier(true) }} />
  const formulierSheet = formulier && (
    <ContractSheet
      onOpgeslagen={(c) => {
        herlaad()
        toon({ tekst: `${c.name} toegevoegd` })
      }}
      onSluit={() => setFormulier(false)}
    />
  )

  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden rijen={5} bedrag />}{formulierSheet}</>

  const rekeningPerId = Object.fromEntries(data.rekeningen.map((r) => [r._id, r]))
  // Opgezegd per een latere datum telt tot die dag nog mee
  const lopend = data.contracten.filter(loopt)
  const beeindigd = data.contracten.filter((c) => !loopt(c))
  const perMaand = som(lopend)
  const letOp = lopend
    .map((c) => ({ contract: c, aandacht: aandacht(c) }))
    .filter((x) => x.aandacht)
    .sort((a, b) => new Date(a.aandacht.datum) - new Date(b.aandacht.datum))

  // "Let op" waar niets meer op staat (laatste opgezegd): terug naar het overzicht
  const weergave = gekozen === 'letop' && letOp.length === 0 ? 'overzicht' : gekozen
  const kies = (id) => setParams(id === 'overzicht' ? {} : { weergave: id }, { replace: true })
  // Groepen: per categorie (zonder categorie: naar soort), of per rekening
  const groepen = weergave === 'rekeningen' ? perRekening(lopend, data.rekeningen) : perCategorie(lopend)

  return (
    <>
      {kop}

      {lopend.length === 0 && beeindigd.length === 0 ? (
        <section className="welkom">
          <BanknotesIcon aria-hidden />
          <h2>Alles wat je vast betaalt, op één plek</h2>
          <p>Energie, verzekeringen, abonnementen. Je ziet wat je per maand kwijt bent, en krijgt een seintje voordat je moet opzeggen.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setFormulier(true)}>
            <PlusIcon aria-hidden />
            Eerste toevoegen
          </button>
        </section>
      ) : (
        <>
          <GrootBedrag bedrag={euro(perMaand, { rond: true })}>per maand, {euro(perMaand * 12, { rond: true })} per jaar</GrootBedrag>
          {letOp.length > 0 && weergave !== 'letop' && (
            <button type="button" className="fin-letop" onClick={() => kies('letop')}>
              <span>{letOp.length === 1 ? `${letOp[0].contract.name} vraagt aandacht` : `${letOp.length} contracten vragen aandacht`}</span>
              <ChevronRightIcon aria-hidden />
            </button>
          )}
          <select className="invoer lasten__weergave" aria-label="Indeling" value={weergave} onChange={(e) => kies(e.target.value)}>
            {WEERGAVEN.filter((w) => w.id !== 'letop' || letOp.length > 0).map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
          </select>

          {weergave === 'maand' ? (
            <PerMaand contracten={data.contracten} />
          ) : (
            <>
              {weergave === 'letop' ? (
                // Wat het eerst moet bovenaan, met de datum erbij
                <div className="lijst">
                  {letOp.map(({ contract: c }, i) => (
                    <ContractRij key={c._id} contract={c} rekening={rekeningPerId[c.accountId]} toonRekening metDatum index={i} />
                  ))}
                </div>

              ) : lopend.length === 0 ? (
                <LijstLeeg
                  titel="Geen lopende contracten"
                  knop={<button type="button" className="btn" onClick={() => setFormulier(true)}><PlusIcon aria-hidden />Contract toevoegen</button>}
                >
                  Alles wat je had is beëindigd.
                </LijstLeeg>
              ) : (
                <div className="lijst">
                  {groepen
                    .filter((g) => g.contracten.length > 0)
                    .map((g) => (
                      <div key={g.sleutel} className="groep">
                        {/* Zonder titel: losse contracten, waar een kop alleen het bedrag zou herhalen */}
                        {g.titel && (
                          <GroepKop
                            titel={g.titel}
                            aantal={g.contracten.length}
                            info={g.sleutel === 'geen' && <Info>Kies bij een contract de rekening waar het van afgaat, dan zie je per rekening wat eraf gaat.</Info>}
                          >
                            {euro(g.totaal)}
                          </GroepKop>
                        )}
                        {g.contracten.map((c, i) => (
                          <ContractRij
                            key={c._id}
                            contract={c}
                            rekening={rekeningPerId[c.accountId]}
                            toonCategorie={g.los}
                            index={i}
                          />
                        ))}
                      </div>
                    ))}
                </div>
              )}

              {/* Beëindigd: onderaan, ingeklapt */}
              {beeindigd.length > 0 && (
                <div className="lasten__beeindigd">
                  <button type="button" className="btn btn--stil" onClick={() => setToonBeeindigd(!toonBeeindigd)} aria-expanded={toonBeeindigd}>
                    {toonBeeindigd ? 'Verberg' : 'Toon'} beëindigd ({beeindigd.length})
                  </button>
                  {toonBeeindigd && (
                    <div className="lijst">
                      {beeindigd.map((c, i) => (
                        <ContractRij key={c._id} contract={c} rekening={rekeningPerId[c.accountId]} toonRekening index={i} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      {formulierSheet}
      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

// Eén contract
export function Contract() {
  const { id } = useParams()
  const { data, laden, traag, fout, herlaad } = useLasten()
  const { melding, toon, sluit, ongedaan } = useMelding()
  const [formulier, setFormulier] = useState(null) // null | { voorinvulling }
  const terug = ['/financien/lasten', 'Vaste lasten']
  const contract = data?.contracten.find((c) => c._id === id)

  if (!contract) {
    if (data && !laden) return <Navigate to={terug[0]} replace />
    return <><FinKop titel="Contract" terug={terug} />{fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={3} bedrag />}</>
  }
  function gewijzigd(tekst, ongedaan) {
    herlaad()
    if (tekst) toon({ tekst, ongedaan })
  }
  return (
    <>
      <ContractPaneel
        contract={contract}
        rekening={data.rekeningen.find((r) => r._id === contract.accountId) ?? null}
        terug={terug}
        onBewerk={(voorinvulling) => setFormulier({ voorinvulling: voorinvulling ?? null })}
        onGewijzigd={gewijzigd}
      />
      {formulier && (
        <ContractSheet contract={contract} voorinvulling={formulier.voorinvulling} onOpgeslagen={() => gewijzigd('Opgeslagen')} onSluit={() => setFormulier(null)} />
      )}
      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

// Eén contract in de lijst: naam met aanbieder, rechts het bedrag per maand
function ContractRij({ contract, rekening, toonRekening, toonCategorie, metDatum = false, index }) {
  const prijs = contract.currentPrice
  const a = aandacht(contract)
  const per = opgezegdPer(contract)
  const categorie = toonCategorie && contract.category !== contract.name && contract.category
  const bijschrift = [categorie, contract.provider, toonRekening && rekening?.name].filter(Boolean)
  // In de lijst "Let op" de datum waar het om gaat, in plaats van aanbieder en rekening
  const meta = metDatum && a ? formatDatum(a.datum) : bijschrift.join(' · ')
  const lopend = loopt(contract)
  return (
    <Rij
      index={index}
      naar={`/financien/lasten/${contract._id}`}
      titel={contract.name}
      meta={meta || SOORTEN[contract.kind].label}
      labels={
        <>
          {a && <Label toon={a.toon}>{a.tekst}</Label>}
          <VanWie ding={contract} />
          {per && <Label>Opgezegd per {formatDatum(per)}</Label>}
        </>
      }
      bedrag={lopend ? euro(contract.monthly) : <span className="zwak-tekst">beëindigd</span>}
      // Bovenaan staat dat het bedragen per maand zijn; alleen als je anders betaalt staat dat erbij
      klein={lopend && prijs && prijs.per !== 'month' && `${euro(prijs.amount)} ${PER[prijs.per].kort}`}
    />
  )
}

const MAANDNAMEN = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString('nl-NL', { month: 'long' }))

// Per maand: wat er in elke maand van het jaar afgaat. Kwartaal- en jaarbedragen staan in de
// maand waarin ze betaald worden, dus je ziet welke maanden duur zijn. Tik op een maand voor de
// contracten. Telt ook beëindigde contracten mee (die kostten toen wel geld).
function PerMaand({ contracten }) {
  const nu = new Date()
  const [jaar, setJaar] = useState(nu.getFullYear())
  const [open, setOpen] = useState(jaar === nu.getFullYear() ? nu.getMonth() : null)
  const maanden = maandoverzicht(contracten, jaar)
  const max = Math.max(1, ...maanden.map((m) => m.totaal))
  const totaal = maanden.reduce((t, m) => t + m.totaal, 0)
  const kiesJaar = (j) => {
    setJaar(j)
    setOpen(j === nu.getFullYear() ? nu.getMonth() : null)
  }

  return (
    <>
      <div className="maand__jaar">
        <button type="button" className="btn btn--stil btn--icoon" onClick={() => kiesJaar(jaar - 1)} disabled={jaar <= nu.getFullYear() - 1} aria-label="Vorig jaar">
          <ChevronLeftIcon aria-hidden />
        </button>
        <strong className="cijfers">{jaar}</strong>
        <button type="button" className="btn btn--stil btn--icoon" onClick={() => kiesJaar(jaar + 1)} disabled={jaar >= nu.getFullYear() + 1} aria-label="Volgend jaar">
          <ChevronRightIcon aria-hidden />
        </button>
        <span className="maand__totaal cijfers">
          {euro(totaal, { rond: true })} <small>{jaar > nu.getFullYear() ? 'verwacht' : 'in totaal'}</small>
        </span>
      </div>
      <div className="lijst maand">
        {maanden.map((m) => {
          const isNu = jaar === nu.getFullYear() && m.maand === nu.getMonth()
          const isOpen = open === m.maand
          return (
            <div key={m.maand} className={`maand__rij-wrap ${isNu ? 'maand__rij-wrap--nu' : ''}`}>
              <button type="button" className="maand__rij" onClick={() => setOpen(isOpen ? null : m.maand)} aria-expanded={isOpen} disabled={m.posten.length === 0}>
                <span className="maand__naam">
                  {MAANDNAMEN[m.maand]}
                  {isNu && <Label>nu</Label>}
                </span>
                <span className="maand__balk" aria-hidden style={{ '--deel': m.totaal / max }} />
                <span className="maand__bedrag cijfers">{m.totaal ? euro(m.totaal) : '–'}</span>
                <ChevronDownIcon aria-hidden className="maand__pijl" />
              </button>
              {isOpen && (
                <ul className="maand__posten">
                  {m.posten.map(({ contract, bedrag, per }) => (
                    <li key={contract._id}>
                      <Link className="rij__link" to={`/financien/lasten/${contract._id}`}>{contract.name}</Link>
                      {per !== 'month' && <Label>{PER[per].label}</Label>}
                      <span className="cijfers">{euro(bedrag)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

// Een kop alleen bij een categorie met meer contracten; de rest staat bij elkaar, met de categorie in de rij
function perCategorie(contracten) {
  const groepen = {}
  for (const c of contracten) {
    const titel = groepVan(c)
    ;(groepen[titel] ??= { sleutel: titel, titel, contracten: [] }).contracten.push(c)
  }
  const alle = Object.values(groepen)
    .map((g) => ({ ...g, totaal: som(g.contracten) }))
    .sort((a, b) => b.totaal - a.totaal)
  const metKop = alle.filter((g) => g.contracten.length > 1)
  const los = alle.filter((g) => g.contracten.length === 1).map((g) => g.contracten[0])
  if (los.length === 0) return metKop
  // Staan er ook groepen met een kop, dan krijgen de losse contracten er samen ook een
  return [...metKop, { sleutel: 'los', titel: metKop.length > 0 && 'Overig', los: true, contracten: los, totaal: som(los) }]
}

function perRekening(contracten, rekeningen) {
  const groepen = rekeningen.map((r) => ({
    sleutel: r._id,
    titel: r.last4 ? `${r.name} · ${r.last4}` : r.name,
    contracten: contracten.filter((c) => c.accountId === r._id),
  }))
  groepen.push({ sleutel: 'geen', titel: 'Geen rekening gekozen', contracten: contracten.filter((c) => !c.accountId || !rekeningen.some((r) => r._id === c.accountId)) })
  return groepen.map((g) => ({ ...g, totaal: som(g.contracten) }))
}

export default VasteLasten
