import { useContext, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PencilSquareIcon, TrashIcon } from '@heroicons/react/20/solid'
import { PlusIcon } from '@heroicons/react/24/outline'
import { useApi } from '../../hooks/useApi'
import { useDelen } from '../../hooks/useDelen'
import { meldStraks } from '../../hooks/useMelding'
import { AppContext } from '../../ui/appContext'
import Kop from '../../ui/Kop'
import { LijstFout, LijstLaden } from '../../ui/LijstStatus'
import MeerDetails from '../../ui/MeerDetails'
import Melding from '../../ui/Melding'
import Popmenu from '../../ui/Popmenu'
import Rij, { Label } from '../../ui/Rij'
import VanWie from '../../ui/VanWie'
import VerwijderSheet from '../../ui/VerwijderSheet'
import { vanWie } from '../../utils/huishouden'
import { deleteLijst, getLijsten, wisAfgerond } from './api'
import { LijstSheet, TaakSheet } from './Formulieren'
import { aantalOpen, afgerond, isNu, openTaken, samenvatting, SORTERINGEN } from './regels'
import TaakRij from './TaakRij'
import { useTaken } from './useTaken'
import './Lijstjes.css'

const VANDAAG = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })
const EERSTE = 6 // zoveel taken van de algemene lijst op de beginpagina, zodat de andere lijstjes in beeld blijven

function useLijsten() {
  const { versie } = useContext(AppContext)
  return useApi(getLijsten, versie, { bewaar: 'lijstjes' })
}

// Veld om snel iets toe te voegen. Na enter is het meteen leeg voor de volgende; ze gaan één voor één
// naar de backend, zodat de volgorde klopt. Mislukt er een, dan komt de tekst terug.
function SnelToevoegen({ lijst, onToevoegen }) {
  const [tekst, setTekst] = useState('')
  const rij = useRef(Promise.resolve())

  function voegToe(e) {
    e.preventDefault()
    const titel = tekst.trim()
    if (!titel) return
    setTekst('')
    rij.current = rij.current.then(async () => {
      if (!(await onToevoegen(lijst, titel))) setTekst((nu) => nu || titel)
    })
  }

  return (
    <form className="lijstje__nieuw" onSubmit={voegToe}>
      <input className="invoer" value={tekst} onChange={(e) => setTekst(e.target.value)} maxLength={200} placeholder="Taak toevoegen" aria-label={`Taak toevoegen aan ${lijst.name}`} autoComplete="off" enterKeyHint="done" />
      <button type="submit" className="btn btn--primair btn--icoon" aria-label="Toevoegen" title="Toevoegen"><PlusIcon aria-hidden /></button>
    </form>
  )
}

// Volgorde kiezen, pas als er iets te sorteren valt. Het lijstje onthoudt de keuze.
function Sorteren({ lijst, taken, acties }) {
  const [keuze, setKeuze] = useState(null) // meteen laten zien, ook als het bewaren nog loopt
  if (taken.length < 2) return null
  async function kies(sort) {
    setKeuze(sort)
    await acties.sorteren(lijst, sort)
    setKeuze(null)
  }
  return (
    <select className="invoer lijstje__sorteren" value={keuze ?? lijst.sort} onChange={(e) => kies(e.target.value)} aria-label={`${lijst.name} sorteren`}>
      {Object.entries(SORTERINGEN).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  )
}

function Taken({ lijst, taken, acties, onOpen }) {
  return (
    <div className="lijst">
      {taken.map((taak, i) => (
        <TaakRij
          key={`${taak.id}-${taak.doneAt}`}
          taak={taak}
          index={i}
          onVink={() => (taak.doneAt ? acties.heropenen : acties.afvinken)(lijst, taak)}
          onOpen={() => onOpen({ lijst, taak })}
        />
      ))}
    </div>
  )
}

function TaakBewerken({ open, lijsten, acties, toon, herlaad, onSluit }) {
  if (!open) return null
  return (
    <TaakSheet
      key={open.taak.id}
      taak={open.taak}
      lijst={open.lijst}
      lijsten={lijsten}
      onOpgeslagen={(tekst) => {
        toon({ tekst })
        herlaad()
      }}
      onStappen={herlaad}
      onVerwijder={(steps) => {
        onSluit()
        acties.verwijderen(open.lijst, { ...open.taak, steps })
      }}
      onSluit={onSluit}
    />
  )
}

// Begin van Lijstjes: de algemene lijst om meteen in te werken, en daaronder de andere lijstjes.
function Lijstjes() {
  const navigate = useNavigate()
  const { huishouden } = useContext(AppContext)
  const { data, traag, fout, herlaad } = useLijsten()
  const { acties, toon, ...melding } = useTaken(herlaad)
  const [open, setOpen] = useState(null) // { lijst, taak }
  const [nieuw, setNieuw] = useState(false)

  const kop = <Kop boven={VANDAAG.format(new Date())} titel="Lijstjes" onder={data && samenvatting(data)} />
  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <>{kop}{traag && <LijstLaden />}</>

  // Deelt een huisgenoot de algemene lijst, dan is dat hier gewoon een van de andere
  const algemeen = data.find((l) => l.main && vanWie(l, huishouden).vanMij)
  const andere = data.filter((l) => l !== algemeen)
  const taken = algemeen ? openTaken(algemeen) : []
  const klaar = algemeen ? afgerond(algemeen).length : 0

  return (
    <>
      {kop}
      <div className="kolommen">
        <div className="kolommen__hoofd">
          {algemeen && (
            <section aria-labelledby="kop-algemeen">
              <div className="lijstje__regel">
                <h2 id="kop-algemeen" className="lijstje__kop"><Link to={`/lijstjes/${algemeen._id}`}>{algemeen.name}</Link><VanWie ding={algemeen} /></h2>
                <Sorteren lijst={algemeen} taken={taken} acties={acties} />
              </div>
              <SnelToevoegen lijst={algemeen} onToevoegen={acties.toevoegen} />
              {taken.length > 0 && <Taken lijst={algemeen} taken={taken.slice(0, EERSTE)} acties={acties} onOpen={setOpen} />}
              {(taken.length > EERSTE || klaar > 0) && (
                <Link to={`/lijstjes/${algemeen._id}`} className="lijstje__meer">
                  {taken.length > EERSTE ? `Alle ${taken.length} taken` : `Bekijk wat klaar is (${klaar})`}
                </Link>
              )}
            </section>
          )}
        </div>
        <div className="kolommen__zij">
          <section aria-labelledby="kop-andere" className="lijstje__andere">
            <h2 id="kop-andere" className="lijstje__kop">Andere lijstjes</h2>
            {andere.length > 0 ? (
              <div className="lijst">
                {andere.map((l, i) => {
                  const nu = openTaken(l).filter(isNu).length
                  return (
                    <Rij
                      key={l._id}
                      index={i}
                      titel={l.name}
                      naar={`/lijstjes/${l._id}`}
                      labels={<>{nu > 0 && <Label toon="amber">{nu} voor vandaag</Label>}<VanWie ding={l} /></>}
                      bedrag={openTaken(l).length || ''}
                    />
                  )
                })}
              </div>
            ) : (
              <p className="gedempt-tekst">Maak een apart lijstje voor bijvoorbeeld de boodschappen of een vereniging.</p>
            )}
            <button type="button" className="btn lijstje__maak" onClick={() => setNieuw(true)}>
              <PlusIcon aria-hidden />
              Lijstje toevoegen
            </button>
          </section>
        </div>
      </div>

      <TaakBewerken open={open} lijsten={data} acties={acties} toon={toon} herlaad={herlaad} onSluit={() => setOpen(null)} />
      {nieuw && <NieuwLijstje onKlaar={(id) => navigate(`/lijstjes/${id}`)} onSluit={() => setNieuw(false)} />}
      <Melding {...melding} />
    </>
  )
}

// Pas naar het nieuwe lijstje als het venster dicht is: anders haalt het sluiten die stap weer weg
function NieuwLijstje({ onKlaar, onSluit }) {
  const gemaakt = useRef(null)
  return (
    <LijstSheet
      onOpgeslagen={(lijst) => {
        gemaakt.current = lijst._id
      }}
      onSluit={() => {
        onSluit()
        if (gemaakt.current) onKlaar(gemaakt.current)
      }}
    />
  )
}

// Eén lijstje op een eigen pagina
export function LijstPagina() {
  const { id } = useParams()
  const { data, laden, traag, fout, herlaad } = useLijsten()
  const lijst = data?.find((l) => l._id === id)
  const terug = ['/lijstjes', 'Lijstjes']

  if (lijst) return <Lijstje key={id} lijst={lijst} lijsten={data} terug={terug} herlaad={herlaad} />
  if (fout) return <><Kop titel="Lijstje" terug={terug} /><LijstFout melding={fout} opnieuw={herlaad} /></>
  if (laden) return <><Kop titel=" " terug={terug} />{traag && <LijstLaden />}</>
  return <Kop titel="Lijstje niet gevonden" onder="Het is verwijderd, of wordt niet meer met je gedeeld." terug={terug} />
}

function Lijstje({ lijst, lijsten, terug, herlaad }) {
  const navigate = useNavigate()
  const { acties, toon, ...melding } = useTaken(herlaad)
  const [open, setOpen] = useState(null) // { lijst, taak }
  const [sheet, setSheet] = useState(null) // null | 'naam' | 'weg' | 'wis'
  const bijgewerkt = (tekst) => {
    toon({ tekst })
    herlaad()
  }
  const delen = useDelen('lists', lijst, { onGewijzigd: bijgewerkt, onFout: (tekst) => toon({ tekst, fout: true }) })
  const taken = openTaken(lijst)
  const klaar = afgerond(lijst)

  return (
    <>
      <Kop titel={lijst.name} onder={[aantalOpen(taken.length), delen.label].filter(Boolean).join(' · ')} terug={terug}>
        <Popmenu
          label={`Meer acties voor ${lijst.name}`}
          items={[
            { label: 'Naam wijzigen', icoon: PencilSquareIcon, onKies: () => setSheet('naam') },
            delen.actie,
            klaar.length > 0 && { label: 'Afgeronde taken wissen…', icoon: TrashIcon, onKies: () => setSheet('wis') },
            delen.vanMij && !lijst.main && { label: 'Lijstje verwijderen…', icoon: TrashIcon, onKies: () => setSheet('weg') },
          ].filter(Boolean)}
        />
      </Kop>

      <div className="lijstje">
        <SnelToevoegen lijst={lijst} onToevoegen={acties.toevoegen} />
        <Sorteren lijst={lijst} taken={taken} acties={acties} />
        {taken.length > 0 && <Taken lijst={lijst} taken={taken} acties={acties} onOpen={setOpen} />}
        {klaar.length > 0 && (
          <div className="lijstje__klaar">
            <MeerDetails titel="Afgerond" samenvatting={String(klaar.length)}>
              <Taken lijst={lijst} taken={klaar} acties={acties} onOpen={setOpen} />
            </MeerDetails>
          </div>
        )}
      </div>

      <TaakBewerken open={open} lijsten={lijsten} acties={acties} toon={toon} herlaad={herlaad} onSluit={() => setOpen(null)} />
      {sheet === 'naam' && <LijstSheet lijst={lijst} onOpgeslagen={() => bijgewerkt('Opgeslagen')} onSluit={() => setSheet(null)} />}
      {sheet === 'wis' && (
        <VerwijderSheet titel="Afgeronde taken wissen?" knop="Wissen" bezigTekst="Wissen…" actie={() => wisAfgerond(lijst._id)} onVerwijderd={() => bijgewerkt('Afgeronde taken gewist')} onSluit={() => setSheet(null)}>
          {klaar.length === 1 ? 'De afgeronde taak verdwijnt' : `De ${klaar.length} afgeronde taken verdwijnen`} definitief. Wat nog open staat blijft.
        </VerwijderSheet>
      )}
      {sheet === 'weg' && (
        <VerwijderSheet
          titel="Lijstje verwijderen?"
          actie={() => deleteLijst(lijst._id)}
          onVerwijderd={() => {
            meldStraks(`${lijst.name} verwijderd`)
            navigate(terug[0], { replace: true })
          }}
          onSluit={() => setSheet(null)}
        >
          <strong>{lijst.name}</strong> verdwijnt definitief, met alle taken erop{lijst.shared && delen.samen ? `, ook voor ${delen.anderen}` : ''}.
        </VerwijderSheet>
      )}
      <Melding {...melding} />
    </>
  )
}

export default Lijstjes
