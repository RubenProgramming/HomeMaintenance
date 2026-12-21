import { useContext, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ArchiveBoxIcon, ChevronLeftIcon, PlusIcon, Squares2X2Icon, CalendarDaysIcon } from '@heroicons/react/24/outline'
import { getAssets, getLabels, getTasks } from '../api'
import { useApi } from '../hooks/useApi'
import { useTaakActies } from '../hooks/useTaakActies'
import { urgentie } from '../utils/datum'
import { AppContext } from '../ui/appContext'
import Kop from '../ui/Kop'
import TandwielLink from '../ui/TandwielLink'
import KlaarKaart, { AllesBijKaart } from '../ui/KlaarKaart'
import HuisTegel from '../ui/HuisTegel'
import Planning from '../ui/Planning'
import ApparaatPaneel from '../ui/ApparaatPaneel'
import ApparaatSheet from '../ui/ApparaatSheet'
import TaakPanelen from '../ui/TaakPanelen'
import { LijstFout } from '../ui/LijstStatus'
import { iconenPerCategorie } from '../ui/categorieIconen'
import './MijnHuis.css'

const VANDAAG = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })

// Volgorde van de tegels: wat aandacht vraagt eerst, apparaten zonder onderhoud achteraan
const RANG = { telaat: 0, week: 1, maand: 2, later: 3, onbekend: 4, leeg: 5 }

// Het startscherm: je huis, apparaat voor apparaat.
// - Bovenaan de Klaar-kaart: de dringendste klus (te laat of deze week) met één grote knop.
// - Daaronder een schakelaar: Apparaten (tegels) of Planning (alle taken op een tijdlijn).
// - Tik op een tegel: het apparaatpaneel (volgende klus, links, overige taken).
// archief: dezelfde pagina voor gearchiveerde apparaten (/archief)
// nieuw: op /apparaten/nieuw staat het formulier "Nieuw apparaat" meteen open
function MijnHuis({ archief = false, nieuw = false }) {
  const navigate = useNavigate()
  const { versie, openToevoegen, openTaakVoor } = useContext(AppContext)
  const [paneelId, setPaneelId] = useState(null)
  const [focusIndex, setFocusIndex] = useState(0)
  const [focusRichting, setFocusRichting] = useState(0) // -1 of 1: waarheen je bladerde
  const [formulier, setFormulier] = useState(nieuw)
  // Weergave in het adres (?weergave=planning), zodat terug en verversen hem onthouden
  const [params, setParams] = useSearchParams()
  const weergave = params.get('weergave') === 'planning' ? 'planning' : 'apparaten'

  const { data, traag, fout, herlaad } = useApi(
    () =>
      Promise.all([getAssets(true), getTasks(), getLabels('categories')]).then(([apparaten, taken, categorieen]) => ({
        apparaten,
        taken,
        categorieen,
      })),
    versie, // na toevoegen via de "+" opnieuw laden
    { bewaar: 'huis' }, // terugkomen: alles staat er meteen, verversen gebeurt op de achtergrond
  )
  const { acties, panelen } = useTaakActies(herlaad)

  const kop = archief ? (
    <>
      <Link to="/" className="terug">
        <ChevronLeftIcon aria-hidden />
        Mijn huis
      </Link>
      <Kop titel="Archief" onder="Apparaten die je niet meer gebruikt. Hun taken staan stil." />
    </>
  ) : (
    <Kop boven={<span className="eerste-hoofdletter">{VANDAAG.format(new Date())}</span>} titel="Mijn huis" onder={data && samenvatting(data)}>
      <button type="button" className="btn btn--primair btn--icoon" onClick={openToevoegen} aria-label="Toevoegen" title="Toevoegen">
        <PlusIcon aria-hidden />
      </button>
      <TandwielLink />
    </Kop>
  )

  const formulierSheet = formulier && (
    <ApparaatSheet
      onOpgeslagen={(a) => navigate(`/apparaten/${a._id}`)}
      onSluit={() => {
        setFormulier(false)
        if (nieuw) navigate('/', { replace: true })
      }}
    />
  )

  // Fout zonder iets om te tonen: melding. Is er nog data van eerder, dan houden we die in beeld.
  if (fout && !data) return <>{kop}<LijstFout melding={fout} opnieuw={herlaad} /></>
  // Laadblokken pas als het echt even duurt; bij het opstarten ligt het startscherm eroverheen
  if (!data) return <>{kop}{traag && <Laden />}{formulierSheet}</>

  const { apparaten: alle, taken, categorieen } = data
  const icoonVan = iconenPerCategorie(categorieen)
  const icoon = (a) => icoonVan[a?.category?.toLowerCase()]
  const apparaten = alle.filter((a) => (archief ? a.archivedAt : !a.archivedAt))
  const aantalArchief = alle.filter((a) => a.archivedAt).length
  const apparaatPerId = Object.fromEntries(alle.map((a) => [a._id, a]))
  // Taken van gearchiveerde apparaten staan stil: die tellen niet mee voor de Klaar-kaart
  const actief = (taak) => apparaatPerId[taak.assetId] && !apparaatPerId[taak.assetId].archivedAt

  // Taken per apparaat, eerstvolgende eerst
  const gesorteerd = [...taken].sort((a, b) => new Date(a.nextDue) - new Date(b.nextDue))
  const takenVan = {}
  for (const taak of gesorteerd) (takenVan[taak.assetId] ??= []).push(taak)

  // Focus: alles wat te laat is of deze week moet, dringendste eerst
  const focus = gesorteerd.filter((t) => ['telaat', 'week'].includes(urgentie(t.nextDue)) && actief(t))
  const focusTaak = focus[focusIndex % Math.max(focus.length, 1)]
  const volgende = gesorteerd.find(actief)

  const tegels = apparaten
    .map((a) => {
      const eigen = takenVan[a._id] ?? []
      const status = eigen.length ? urgentie(eigen[0].nextDue) : 'leeg'
      // Speelt er nog meer (te laat of deze week)? Dan een "+1" op de tegel
      const extra = eigen.slice(1).filter((t) => ['telaat', 'week'].includes(urgentie(t.nextDue))).length
      return { apparaat: a, taak: eigen[0] ?? null, status, extra }
    })
    .sort((x, y) => RANG[x.status] - RANG[y.status] || new Date(x.taak?.nextDue) - new Date(y.taak?.nextDue))

  const paneelApparaat = paneelId && apparaatPerId[paneelId]

  // ---------- Weergave ----------
  const planning = weergave === 'planning' && !archief
  const actieveTaken = gesorteerd.filter(actief)
  function kiesWeergave(w) {
    setParams(w === 'planning' ? { weergave: 'planning' } : {}, { replace: true })
  }

  return (
    <>
      {kop}

      {!archief &&
        (focusTaak ? (
          <KlaarKaart
            // key: na afvinken een "nieuwe" kaart, met een nieuwe inloop
            key={`${focusTaak._id}-${focusTaak.nextDue}`}
            taak={focusTaak}
            apparaat={apparaatPerId[focusTaak.assetId]}
            icoon={icoon(apparaatPerId[focusTaak.assetId])}
            nummer={(focusIndex % focus.length) + 1}
            totaal={focus.length}
            richting={focusRichting}
            onNaar={(i, r) => {
              setFocusIndex(i)
              setFocusRichting(r)
            }}
            onKlaar={acties.afvinken}
            onLater={acties.uitstellen}
            onApparaat={(a) => setPaneelId(a._id)}
          />
        ) : (
          apparaten.length > 0 && <AllesBijKaart volgende={volgende} apparaat={volgende && apparaatPerId[volgende.assetId]} />
        ))}

      {!archief && apparaten.length > 0 && (
        <div className="huis__balk">
          <div className="segment huis__weergave" role="radiogroup" aria-label="Weergave">
            {[
              { id: 'apparaten', label: 'Apparaten', icoon: Squares2X2Icon, aantal: apparaten.length },
              { id: 'planning', label: 'Planning', icoon: CalendarDaysIcon, aantal: actieveTaken.length },
            ].map(({ id, label, icoon: Icoon, aantal }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={weergave === id}
                className="segment__optie"
                onClick={() => kiesWeergave(id)}
              >
                <Icoon aria-hidden />
                {label}
                <span className="huis__aantal cijfers">{aantal}</span>
              </button>
            ))}
          </div>

        </div>
      )}

      {planning ? (
        actieveTaken.length > 0 ? (
          <Planning taken={actieveTaken} apparaatPerId={apparaatPerId} icoon={icoon} acties={acties} />
        ) : (
          <div className="huis__leeg">Nog geen onderhoud gepland. Tik op een apparaat om onderhoud toe te voegen.</div>
        )
      ) : apparaten.length === 0 && !archief ? (
        <section className="huis__welkom">
          <h2>Welkom thuis</h2>
          <p>Loop je huis door en voeg je apparaten toe. Per apparaat stel je in welk onderhoud erbij hoort; de app houdt de rest bij.</p>
          <button type="button" className="btn btn--primair btn--groot" onClick={openToevoegen}>
            <PlusIcon aria-hidden />
            Apparaten toevoegen
          </button>
        </section>
      ) : (
        <div className="huistegels">
          {tegels.map(({ apparaat, taak, status, extra }, index) => (
            <HuisTegel
              key={apparaat._id}
              apparaat={apparaat}
              icoon={icoon(apparaat)}
              taak={archief ? null : taak}
              status={archief ? 'later' : status}
              extra={archief ? 0 : extra}
              index={index}
              onOpen={(a) => (archief ? navigate(`/apparaten/${a._id}`) : setPaneelId(a._id))}
            />
          ))}
          {!archief && (
            <button type="button" className="huistegel huistegel--nieuw" onClick={openToevoegen}>
              <PlusIcon aria-hidden />
              Apparaat
            </button>
          )}
          {archief && apparaten.length === 0 && <p className="zwak-tekst">Het archief is leeg.</p>}
        </div>
      )}

      {!archief && aantalArchief > 0 && (
        <Link to="/archief" className="huis__archief">
          <ArchiveBoxIcon aria-hidden />
          Archief ({aantalArchief})
        </Link>
      )}

      {paneelApparaat && (
        <ApparaatPaneel
          apparaat={paneelApparaat}
          icoon={icoon(paneelApparaat)}
          taken={takenVan[paneelApparaat._id] ?? []}
          acties={acties}
          onTaakToevoegen={openTaakVoor}
          onSluit={() => setPaneelId(null)}
        />
      )}
      <TaakPanelen {...panelen} />
      {formulierSheet}
    </>
  )
}

// Eén zin onder de titel: hoe staat je huis ervoor?
function samenvatting({ apparaten, taken }) {
  const actief = new Set(apparaten.filter((a) => !a.archivedAt).map((a) => a._id))
  const eigen = taken.filter((t) => actief.has(t.assetId))
  const laat = new Set(eigen.filter((t) => urgentie(t.nextDue) === 'telaat').map((t) => t.assetId)).size
  const week = eigen.filter((t) => urgentie(t.nextDue) === 'week').length
  if (actief.size === 0) return 'Nog leeg. Tijd om je huis door te lopen.'
  if (laat === 1) return '1 apparaat vraagt aandacht.'
  if (laat > 1) return `${laat} apparaten vragen aandacht.`
  if (week === 1) return 'Eén klusje deze week.'
  if (week > 1) return `${week} klusjes deze week.`
  return 'Alles is bij. Lekker.'
}

// Skelet in de vorm van de pagina, zodat er niets verspringt
function Laden() {
  return (
    <div aria-busy="true" aria-label="Laden">
      <div className="skelet" style={{ height: 168, borderRadius: 22, marginBottom: 24 }} />
      <div className="huistegels">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skelet" style={{ height: 148, borderRadius: 22 }} />
        ))}
      </div>
    </div>
  )
}

export default MijnHuis
