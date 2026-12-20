import { useContext, useState } from 'react'
import { useSearchParams } from 'react-router'
import { BanknotesIcon, ExclamationTriangleIcon, PlusIcon, Squares2X2Icon, WalletIcon } from '@heroicons/react/24/outline'
import { ChevronRightIcon } from '@heroicons/react/20/solid'
import { getContracten, getRekeningen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { formatDatum } from '../utils/datum'
import { PER, SOORTEN, aandacht, euro } from '../utils/geld'
import Kop from '../ui/Kop'
import ContractPaneel from '../ui/ContractPaneel'
import ContractSheet from '../ui/ContractSheet'
import Melding from '../ui/Melding'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './VasteLasten.css'

const WEERGAVEN = [
  { id: 'overzicht', label: 'Overzicht', icoon: Squares2X2Icon },
  { id: 'rekeningen', label: 'Per rekening', icoon: WalletIcon },
]

const som = (contracten) => contracten.reduce((t, c) => t + c.monthly, 0)

// Vaste lasten: contracten, verzekeringen en abonnementen.
// - bovenaan wat je in totaal per maand en per jaar kwijt bent
// - "Let op": contracten waarvan de opzegdeadline nadert, of die afgelopen zijn
// - Overzicht (per categorie) of Per rekening (hoeveel er van elke rekening af gaat)
// Bedragen die per kwartaal of jaar gaan, rekent de backend om naar per maand (monthly).
function VasteLasten() {
  const { versie, ververs } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const [params, setParams] = useSearchParams()
  const weergave = WEERGAVEN.some((w) => w.id === params.get('weergave')) ? params.get('weergave') : 'overzicht'
  const [paneelId, setPaneelId] = useState(null)
  const [formulier, setFormulier] = useState(null) // null | 'nieuw' | contract (bewerken)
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
      contract={formulier === 'nieuw' ? null : formulier}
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
  const lopend = data.contracten.filter((c) => !c.archivedAt)
  const beeindigd = data.contracten.filter((c) => c.archivedAt)
  const perMaand = som(lopend)
  const letOp = lopend
    .map((c) => ({ contract: c, aandacht: aandacht(c) }))
    .filter((x) => x.aandacht)
    .sort((a, b) => new Date(a.aandacht.datum) - new Date(b.aandacht.datum))
  const paneelContract = paneelId && data.contracten.find((c) => c._id === paneelId)

  // Groepen: per categorie (zonder categorie: naar soort), of per rekening
  const groepen = weergave === 'rekeningen' ? perRekening(lopend, data.rekeningen) : perCategorie(lopend)

  return (
    <>
      {kop(lopend.length > 0 ? `${lopend.length} lopend` : null)}

      {lopend.length === 0 && beeindigd.length === 0 ? (
        <section className="lasten__welkom">
          <BanknotesIcon aria-hidden />
          <h2>Alles wat je vast betaalt, op één plek</h2>
          <p>
            Energie, water, verzekeringen, abonnementen: voeg ze toe met het bedrag en de rekening waarvan ze betaald worden.
            Je ziet dan wat je per maand kwijt bent, en je krijgt een melding voordat je moet opzeggen.
          </p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setFormulier('nieuw')}>
            <PlusIcon aria-hidden />
            Eerste toevoegen
          </button>
        </section>
      ) : (
        <>
          <section className="lasten__totaal" aria-label="Totaal">
            <div>
              <span className="lasten__totaal-label">Per maand</span>
              <strong className="serif cijfers">{euro(perMaand)}</strong>
            </div>
            <div>
              <span className="lasten__totaal-label">Per jaar</span>
              <strong className="serif cijfers">{euro(perMaand * 12, { rond: true })}</strong>
            </div>
            {data.rekeningen.length > 0 && (
              <ul className="lasten__rekeningen">
                {perRekening(lopend, data.rekeningen)
                  .filter((g) => g.contracten.length > 0)
                  .map((g) => (
                    <li key={g.sleutel}>
                      <span>{g.titel}</span>
                      <span className="cijfers">{euro(g.totaal)} p/m</span>
                    </li>
                  ))}
              </ul>
            )}
          </section>

          {letOp.length > 0 && (
            <section className="lasten__letop" aria-labelledby="kop-letop">
              <h2 id="kop-letop">
                <ExclamationTriangleIcon aria-hidden />
                Let op
              </h2>
              <ul>
                {letOp.map(({ contract, aandacht: a }) => (
                  <li key={contract._id}>
                    <button type="button" className={`lasten__letop-rij lasten__letop-rij--${a.toon}`} onClick={() => setPaneelId(contract._id)}>
                      <span className="lasten__letop-naam">{contract.name}</span>
                      <span className="lasten__letop-tekst">
                        {a.tekst} · {formatDatum(a.datum)}
                      </span>
                      <ChevronRightIcon aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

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

          {lopend.length === 0 ? (
            <p className="lasten__leeg">Geen lopende contracten.</p>
          ) : (
            <div className="lijst">
              {groepen
                .filter((g) => g.contracten.length > 0)
                .map((g) => (
                  <div key={g.sleutel} className="groep">
                    <div className="groep__kop">
                      {g.titel}
                      <span className="groep__aantal">{g.contracten.length}</span>
                      <span className="groep__rechts cijfers">{euro(g.totaal)} p/m</span>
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

      {paneelContract && (
        <ContractPaneel
          // key: na een wijziging met de nieuwe gegevens, zonder het paneel te sluiten
          key={paneelContract._id}
          contract={paneelContract}
          rekening={rekeningPerId[paneelContract.accountId] ?? null}
          onBewerk={() => {
            setFormulier(paneelContract)
          }}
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
function ContractRij({ contract, rekening, toonRekening, index, onOpen }) {
  const prijs = contract.currentPrice
  const a = aandacht(contract)
  const meta = [contract.provider, toonRekening && rekening?.name].filter(Boolean).join(' · ')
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
              {a && <span className={`lasten__label lasten__label--${a.toon}`}>{a.tekst}</span>}
            </span>
          </span>
          <span className="lasten__bedrag cijfers">
            {contract.archivedAt ? (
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

function perCategorie(contracten) {
  const groepen = {}
  for (const c of contracten) {
    const titel = c.category || SOORTEN[c.kind].meervoud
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
