import { useContext, useState } from 'react'
import { useSearchParams } from 'react-router'
import { BanknotesIcon, ChartBarIcon, PlusIcon, Squares2X2Icon, WalletIcon } from '@heroicons/react/24/outline'
import { getContracten, getRekeningen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { formatDatum } from '../utils/datum'
import { PER, SOORTEN, aandacht, euro, groepVan, jaaroverzicht, loopt, opgezegdPer } from '../utils/geld'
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
  { id: 'jaar', label: 'Per jaar', icoon: ChartBarIcon },
]

const som = (contracten) => contracten.reduce((t, c) => t + c.monthly, 0)

// Vaste lasten: contracten, verzekeringen en abonnementen.
// - bovenaan wat je in totaal per maand en per jaar kwijt bent
// - per categorie of per rekening (met het totaal in de kop van elke groep), of per jaar
// - filter: lopend, "let op" (opzegdeadline nadert, of afgelopen) of beëindigd
// Bedragen die per kwartaal of jaar gaan, rekent de backend om naar per maand (monthly).
function VasteLasten() {
  const { versie, ververs } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const [params, setParams] = useSearchParams()
  const weergave = WEERGAVEN.some((w) => w.id === params.get('weergave')) ? params.get('weergave') : 'overzicht'
  const [paneelId, setPaneelId] = useState(null)
  const [formulier, setFormulier] = useState(null) // null | 'nieuw' | { contract, voorinvulling } (bewerken)
  const [filter, setFilter] = useState('lopend') // 'lopend' | 'letop' | 'beeindigd'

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
  const getoond = { letop: letOp.length, beeindigd: beeindigd.length }[filter] === 0 ? 'lopend' : filter
  const FILTERS = [
    { id: 'lopend', label: 'Lopend', aantal: lopend.length },
    letOp.length > 0 && { id: 'letop', label: 'Let op', aantal: letOp.length, toon: letOp.some((x) => x.aandacht.toon === 'rood') ? 'rood' : 'amber' },
    beeindigd.length > 0 && { id: 'beeindigd', label: 'Beëindigd', aantal: beeindigd.length },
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

          {weergave === 'jaar' ? (
            <Jaaroverzicht contracten={data.contracten} />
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
              ) : getoond === 'beeindigd' ? (
                <div className="lijst">
                  {beeindigd.map((c, i) => (
                    <ContractRij key={c._id} contract={c} rekening={rekeningPerId[c.accountId]} toonRekening index={i} onOpen={() => setPaneelId(c._id)} />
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

// Per jaar: vorig jaar, dit jaar en volgend jaar, per categorie, met het verschil per jaar.
// Telt ook beëindigde contracten mee (die kostten toen wel geld).
function Jaaroverzicht({ contracten }) {
  const nu = new Date().getFullYear()
  const jaren = [nu - 1, nu, nu + 1]
  const { groepen, totaal } = jaaroverzicht(contracten, jaren)
  const max = Math.max(1, ...groepen.map((g) => g.perJaar[nu]))
  const verschil = (j) => (totaal[j - 1] > 0 ? totaal[j] / totaal[j - 1] - 1 : null)

  if (groepen.length === 0) return <p className="lasten__leeg">Nog geen bedragen om te tonen.</p>

  return (
    <div className="lijst jaar">
      <table className="jaar__tabel">
        <thead>
          <tr>
            <th scope="col">Categorie</th>
            {jaren.map((j) => (
              <th key={j} scope="col" className="cijfers">
                {j}
                {j > nu && <small>verwacht</small>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groepen.map((g) => (
            <tr key={g.titel}>
              <th scope="row">
                {g.titel}
                {/* Balkje: aandeel van dit jaar, zodat je in één oogopslag ziet waar het geld heen gaat */}
                <span className="jaar__balk" style={{ '--deel': g.perJaar[nu] / max }} aria-hidden />
              </th>
              {jaren.map((j) => (
                <td key={j} className="cijfers">{g.perJaar[j] ? euro(g.perJaar[j], { rond: true }) : '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Totaal</th>
            {jaren.map((j) => {
              const v = verschil(j)
              return (
                <td key={j} className="cijfers">
                  {euro(totaal[j], { rond: true })}
                  {v != null && Math.abs(v) >= 0.005 && (
                    <small className={v > 0 ? 'jaar__op' : 'jaar__neer'}>
                      {v > 0 ? '+' : ''}
                      {(v * 100).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}%
                    </small>
                  )}
                </td>
              )
            })}
          </tr>
        </tfoot>
      </table>
    </div>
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
