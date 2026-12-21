import { useContext, useState } from 'react'
import { BuildingLibraryIcon, PlusIcon } from '@heroicons/react/24/outline'
import { getVermogen } from '../api'
import { useApi } from '../hooks/useApi'
import { useMelding } from '../hooks/useMelding'
import { formatDatum } from '../utils/datum'
import { euro } from '../utils/geld'
import { bijdrage, isDicht, REKENING_SOORTEN, vermogenGroepen, verschilDitJaar } from '../utils/vermogen'
import { AppContext } from './appContext'
import Info from './Info'
import { LijstFout, LijstLaden } from './LijstStatus'
import MeerDetails from './MeerDetails'
import Melding from './Melding'
import RekeningPaneel from './RekeningPaneel'
import RekeningSheet from './RekeningSheet'
import './Lijst.css'
import './Financien.css'

// De tab Vermogen: alles wat je hebt en wat je nog moet betalen, met het totaal nu en per jaar.
// Wat in box 3 hoort staat vanzelf ook bij Aangifte (zelfde cijfers, zie backend/vermogen.py).
function Vermogen() {
  const { versie } = useContext(AppContext)
  const { melding, toon, sluit } = useMelding()
  const [paneelId, setPaneelId] = useState(null)
  const [nieuw, setNieuw] = useState(false)
  const { data, traag, fout, herlaad } = useApi(getVermogen, versie, { bewaar: 'vermogen' })

  function gewijzigd(tekst) {
    herlaad()
    if (tekst) toon({ tekst })
  }

  if (fout && !data) return <LijstFout melding={fout} opnieuw={herlaad} />
  if (!data) return traag && <LijstLaden rijen={4} />

  const paneel = data.accounts.find((r) => r._id === paneelId)
  const groepen = vermogenGroepen(data.accounts)
  const dicht = data.accounts.filter((r) => isDicht(r))
  const verschil = verschilDitJaar(data)
  const mist = data.now.missing

  return (
    <>
      {data.accounts.length === 0 ? (
        <section className="lasten__welkom">
          <BuildingLibraryIcon aria-hidden />
          <h2>Wat heb je bij elkaar?</h2>
          <p>Voeg je rekeningen, beleggingen en schulden toe. Je ziet dan je totale vermogen, en de cijfers voor box 3 staan vanzelf bij Aangifte.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={() => setNieuw(true)}>
            <PlusIcon aria-hidden />
            Rekening of bezit toevoegen
          </button>
        </section>
      ) : (
        <>
          <section className="lasten__tegels" aria-label="Vermogen nu">
            <div className="lasten__tegel">
              <span>Vermogen nu</span>
              <strong className="cijfers">{euro(data.now.total, { rond: true })}</strong>
              {verschil !== null && <span className="cijfers">{verschil < 0 ? '−' : '+'} {euro(Math.abs(verschil), { rond: true })} dit jaar</span>}
            </div>
            <div className="lasten__tegel">
              <span>Schulden <Info>Al van je vermogen afgetrokken, met je hypotheek erbij.</Info></span>
              <strong className="cijfers">{euro(data.now.debts, { rond: true })}</strong>
              <span className="cijfers">Bezit {euro(data.now.assets, { rond: true })}</span>
            </div>
          </section>
          {mist.length > 0 && <p className="vermogen__mist">Nog zonder stand, dus niet meegeteld: {mist.join(', ')}.</p>}

          <div className="lijst">
            {groepen.map((g) => (
              <div key={g.id} className="groep">
                <div className="groep__kop lasten__groep-kop">
                  <span className="lasten__groep-naam">{g.label}</span>
                  {g.rekeningen.length > 1 && <span className="groep__aantal">{g.rekeningen.length}</span>}
                  {g.totaal !== null && g.rekeningen.length > 1 && <span className="groep__rechts cijfers">{euro(g.totaal, { rond: true })}</span>}
                </div>
                {g.rekeningen.map((r, i) => <RekeningRij key={r._id} rekening={r} index={i} onOpen={() => setPaneelId(r._id)} />)}
              </div>
            ))}
          </div>
          <button type="button" className="btn btn--stil inkomen__toevoegen" onClick={() => setNieuw(true)}>
            <PlusIcon aria-hidden />
            Rekening of bezit toevoegen
          </button>

          {dicht.length > 0 && (
            <MeerDetails titel="Niet meer actief" samenvatting={String(dicht.length)}>
              <div className="lijst">
                {dicht.map((r, i) => <RekeningRij key={r._id} rekening={r} index={i} onOpen={() => setPaneelId(r._id)} />)}
              </div>
            </MeerDetails>
          )}

          {data.history.length > 0 && (
            <>
              <h2 className="inkomen__kop">Per jaar</h2>
              <dl className="opbouw">
                {data.history.map((h) => (
                  <div key={h.date}>
                    <dt>
                      1 januari {h.date.slice(0, 4)}
                      {h.missing.length > 0 && <Info label="Niet compleet">Zonder {h.missing.join(', ')}: daarvan is de stand op die dag niet ingevuld.</Info>}
                    </dt>
                    <dd className="cijfers">{euro(h.total, { rond: true })}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </>
      )}

      {paneel && <RekeningPaneel key={paneel._id} rekening={paneel} rekeningen={data.accounts} onGewijzigd={gewijzigd} onSluit={() => setPaneelId(null)} />}
      {nieuw && <RekeningSheet onOpgeslagen={gewijzigd} onSluit={() => setNieuw(false)} />}
      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

function RekeningRij({ rekening, index, onOpen }) {
  const soort = REKENING_SOORTEN[rekening.type].label
  const wat = [rekening.name.toLowerCase() === soort.toLowerCase() ? null : soort, rekening.provider].filter(Boolean).join(' · ')
  const bedrag = bijdrage(rekening)
  return (
    <div className="rij-wrap" style={{ '--i': Math.min(index, 12) }}>
      <div className="rij-clip">
        <div className="rij lasten__rij">
          <span className="rij__hoofd">
            <button type="button" className="rij__titel rij__knop rij__link" onClick={onOpen}>{rekening.name}</button>
            <span className="rij__meta">{rekening.closedAt ? `Tot ${formatDatum(rekening.closedAt)}` : wat || '\u00a0'}</span>
          </span>
          <span className="lasten__bedrag cijfers">
            {bedrag === null ? <span className="zwak-tekst">Invullen</span> : euro(bedrag, { rond: true })}
            {rekening.current && <small>{formatDatum(rekening.current.date)}</small>}
          </span>
        </div>
      </div>
    </div>
  )
}

export default Vermogen
