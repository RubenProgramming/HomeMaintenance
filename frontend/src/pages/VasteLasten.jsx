import { useContext, useState } from 'react'
import { useSearchParams } from 'react-router'
import { BanknotesIcon, CalendarDaysIcon, PlusIcon, Squares2X2Icon, WalletIcon } from '@heroicons/react/24/outline'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid'
import { getContracten, getRekeningen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { formatDatum } from '../utils/datum'
import { PER, SOORTEN, aandacht, euro, groepVan, loopt, maandoverzicht, opgezegdPer } from '../utils/geld'
import Kop from '../ui/Kop'
import ContractPaneel from '../ui/ContractPaneel'
import ContractSheet from '../ui/ContractSheet'
import Melding from '../ui/Melding'
import Info from '../ui/Info'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './VasteLasten.css'

const WEERGAVEN = [
  { id: 'overzicht', label: 'Categorie', icoon: Squares2X2Icon },
  { id: 'rekeningen', label: 'Rekening', icoon: WalletIcon },
  { id: 'maand', label: 'Per maand', icoon: CalendarDaysIcon },
]

const som = (contracten) => contracten.reduce((t, c) => t + c.monthly, 0)

// Vaste lasten: contracten, verzekeringen en abonnementen.
// - bovenaan wat je in totaal per maand en per jaar kwijt bent
// - per categorie of per rekening (met het totaal in de kop van elke groep), of per maand
//   (wat er in elke maand van het jaar echt afgaat)
// - filter: lopend of "let op" (opzegdeadline nadert, of afgelopen); beëindigd ingeklapt onderaan
// Bedragen die per kwartaal of jaar gaan, rekent de backend om naar per maand (monthly).
function VasteLasten() {
  const { versie, ververs } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const [params, setParams] = useSearchParams()
  const weergave = WEERGAVEN.some((w) => w.id === params.get('weergave')) ? params.get('weergave') : 'overzicht'
  const [paneelId, setPaneelId] = useState(null)
  const [formulier, setFormulier] = useState(null) // null | 'nieuw' | { contract, voorinvulling } (bewerken)
  const [filter, setFilter] = useState('lopend') // 'lopend' | 'letop'
  const [toonBeeindigd, setToonBeeindigd] = useState(false)

  const { data, traag, fout, herlaad } = useApi(
    () => Promise.all([getContracten(true), getRekeningen()]).then(([contracten, rekeningen]) => ({ contracten, rekeningen })),
    versie,
    { bewaar: 'lasten' },
  )

  const kop = (onder) => (
    <Kop titel="Vaste lasten" onder={onder}>
      <button type="button" className="btn lasten__nieuw-knop" onClick={() => setFormulier('nieuw')}>
        <PlusIcon aria-hidden />
        Contract toevoegen
      </button>
    </Kop>
  )
  const formulierSheet = formulier && (
    <ContractSheet
      contract={formulier === 'nieuw' ? null : formulier.contract}
      voorinvulling={formulier === 'nieuw' ? null : formulier.voorinvulling}
      onOpgeslagen={(c) => {
        herlaad()
        ververs()
        toon({ tekst: formulier === 'nieuw' ? `${c.name} toegevoegd` : 'Opgeslagen' })
      }}
      onSluit={() => setFormulier(null)}
    />
  )

  if (fout && !data) return <>{kop()}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop()}{traag && <LijstLaden rijen={5} />}{formulierSheet}</>

  const rekeningPerId = Object.fromEntries(data.rekeningen.map((r) => [r._id, r]))
  // Opgezegd per een latere datum telt tot die dag nog mee
  const lopend = data.contracten.filter(loopt)
  const beeindigd = data.contracten.filter((c) => !loopt(c))
  const perMaand = som(lopend)
  const letOp = lopend
    .map((c) => ({ contract: c, aandacht: aandacht(c) }))
    .filter((x) => x.aandacht)
    .sort((a, b) => new Date(a.aandacht.datum) - new Date(b.aandacht.datum))
  const paneelContract = paneelId && data.contracten.find((c) => c._id === paneelId)

  // Groepen: per categorie (zonder categorie: naar soort), of per rekening
  const groepen = weergave === 'rekeningen' ? perRekening(lopend, data.rekeningen) : perCategorie(lopend)
  // Een filter dat leeg raakte (laatste opgezegd): terug naar lopend
  const getoond = filter === 'letop' && letOp.length === 0 ? 'lopend' : filter
  const FILTERS = [
    { id: 'lopend', label: 'Lopend', aantal: lopend.length },
    letOp.length > 0 && { id: 'letop', label: 'Let op', aantal: letOp.length, toon: letOp.some((x) => x.aandacht.toon === 'rood') ? 'rood' : 'amber' },
  ].filter(Boolean)

  return (
    <>
      {kop(lopend.length > 0 ? `${lopend.length} lopend` : null)}

      {lopend.length === 0 && beeindigd.length === 0 ? (
        <section className="lasten__welkom">
          <BanknotesIcon aria-hidden />
          <h2>Alles wat je vast betaalt, op één plek</h2>
          <p>Energie, verzekeringen, abonnementen. Je ziet wat je per maand kwijt bent, en krijgt een seintje voordat je moet opzeggen.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setFormulier('nieuw')}>
            <PlusIcon aria-hidden />
            Eerste toevoegen
          </button>
        </section>
      ) : (
        <>
          <section className="lasten__tegels" aria-label="Totaal">
            <div className="lasten__tegel">
              <span>Per maand</span>
              <strong className="cijfers">{euro(perMaand)}</strong>
            </div>
            <div className="lasten__tegel">
              <span>Per jaar</span>
              <strong className="cijfers">{euro(perMaand * 12, { rond: true })}</strong>
            </div>
          </section>

          <div className="segment lasten__weergave" role="radiogroup" aria-label="Weergave">
            {WEERGAVEN.map(({ id, label, icoon: Icoon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={weergave === id}
                className="segment__optie"
                onClick={() => setParams(id === 'overzicht' ? {} : { weergave: id }, { replace: true })}
              >
                <Icoon aria-hidden />
                {label}
              </button>
            ))}
          </div>

          {weergave === 'maand' ? (
            <PerMaand contracten={data.contracten} onOpen={setPaneelId} />
          ) : (
            <>
              {FILTERS.length > 1 && (
                <div className="keuzes lasten__filter" role="radiogroup" aria-label="Welke contracten">
                  {FILTERS.map((f) => (
                    <button key={f.id} type="button" role="radio" aria-checked={getoond === f.id} className="keuze" onClick={() => setFilter(f.id)}>
                      {f.label} <span className={`cijfers lasten__filter-aantal ${f.toon ? `lasten__filter-aantal--${f.toon}` : ''}`}>{f.aantal}</span>
                    </button>
                  ))}
                </div>
              )}

              {getoond === 'letop' ? (
                // Wat het eerst moet bovenaan, met de datum erbij
                <div className="lijst">
                  {letOp.map(({ contract: c }, i) => (
                    <ContractRij key={c._id} contract={c} rekening={rekeningPerId[c.accountId]} toonRekening metDatum index={i} onOpen={() => setPaneelId(c._id)} />
                  ))}
                </div>

              ) : lopend.length === 0 ? (
                <p className="lasten__leeg">Geen lopende contracten.</p>
              ) : (
                <div className="lijst">
                  {groepen
                    .filter((g) => g.contracten.length > 0)
                    .map((g) => (
                      <div key={g.sleutel} className="groep">
                        {/* Het totaal staat bij wat het optelt: in de kop van de groep */}
                        <div className="groep__kop lasten__groep-kop">
                          <span className="lasten__groep-naam">{g.titel}</span>
                          <span className="groep__aantal">{g.contracten.length}</span>
                          {g.sleutel === 'geen' && <Info>Kies bij een contract de rekening waar het van afgaat, dan zie je per rekening wat eraf gaat.</Info>}
                          <span className="groep__rechts cijfers">
                            {euro(g.totaal)} <small>p/m</small>
                          </span>
                        </div>
                        {g.contracten.map((c, i) => (
                          <ContractRij
                            key={c._id}
                            contract={c}
                            rekening={rekeningPerId[c.accountId]}
                            toonRekening={weergave !== 'rekeningen'}
                            index={i}
                            onOpen={() => setPaneelId(c._id)}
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
                        <ContractRij key={c._id} contract={c} rekening={rekeningPerId[c.accountId]} toonRekening index={i} onOpen={() => setPaneelId(c._id)} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      {paneelContract && (
        <ContractPaneel
          // key: na een wijziging met de nieuwe gegevens, zonder het paneel te sluiten
          key={paneelContract._id}
          contract={paneelContract}
          rekening={rekeningPerId[paneelContract.accountId] ?? null}
          onBewerk={(voorinvulling) => setFormulier({ contract: paneelContract, voorinvulling: voorinvulling ?? null })}
          onGewijzigd={(tekst) => {
            herlaad()
            if (tekst) toon({ tekst })
          }}
          onSluit={() => setPaneelId(null)}
        />
      )}
      {formulierSheet}
      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

// Eén contract in de lijst: naam, aanbieder en rekening, rechts het bedrag per maand
function ContractRij({ contract, rekening, toonRekening, metDatum = false, index, onOpen }) {
  const prijs = contract.currentPrice
  const a = aandacht(contract)
  const per = opgezegdPer(contract)
  // In de lijst "Let op" de datum waar het om gaat, in plaats van aanbieder en rekening
  const meta = metDatum && a ? formatDatum(a.datum) : [contract.provider, toonRekening && rekening?.name].filter(Boolean).join(' · ')
  return (
    <div className="rij-wrap" style={{ '--i': Math.min(index, 12) }}>
      <div className="rij-clip">
        <div className="rij lasten__rij">
          <span className="rij__hoofd">
            <button type="button" className="rij__titel rij__knop rij__link" onClick={onOpen}>
              {contract.name}
            </button>
            <span className="rij__meta">
              {meta || SOORTEN[contract.kind].label}
              {a && (
                <span className={`lasten__label lasten__label--${a.toon}`}>
                  {a.tekst}
                </span>
              )}
              {per && <span className="lasten__label lasten__label--stil">Opgezegd per {formatDatum(per)}</span>}
            </span>
          </span>
          <span className="lasten__bedrag cijfers">
            {!loopt(contract) ? (
              <span className="zwak-tekst">beëindigd</span>
            ) : (
              <>
                {euro(contract.monthly)}
                <small>{prijs && prijs.per !== 'month' ? `${euro(prijs.amount)} ${PER[prijs.per].kort}` : 'p/m'}</small>
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  )
}

const MAANDNAMEN = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString('nl-NL', { month: 'long' }))

// Per maand: wat er in elke maand van het jaar afgaat. Kwartaal- en jaarbedragen staan in de
// maand waarin ze betaald worden, dus je ziet welke maanden duur zijn. Tik op een maand voor de
// contracten. Telt ook beëindigde contracten mee (die kostten toen wel geld).
function PerMaand({ contracten, onOpen }) {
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
                  {isNu && <span className="lasten__label lasten__label--stil">nu</span>}
                </span>
                <span className="maand__balk" aria-hidden style={{ '--deel': m.totaal / max }} />
                <span className="maand__bedrag cijfers">{m.totaal ? euro(m.totaal) : '–'}</span>
                <ChevronDownIcon aria-hidden className="maand__pijl" />
              </button>
              {isOpen && (
                <ul className="maand__posten">
                  {m.posten.map(({ contract, bedrag, per }) => (
                    <li key={contract._id}>
                      <button type="button" className="rij__link" onClick={() => onOpen(contract._id)}>
                        {contract.name}
                      </button>
                      {per !== 'month' && <span className="lasten__label lasten__label--stil">{PER[per].label}</span>}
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

function perCategorie(contracten) {
  const groepen = {}
  for (const c of contracten) {
    const titel = groepVan(c)
    ;(groepen[titel] ??= { sleutel: titel, titel, contracten: [] }).contracten.push(c)
  }
  return Object.values(groepen)
    .map((g) => ({ ...g, totaal: som(g.contracten) }))
    .sort((a, b) => b.totaal - a.totaal)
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
