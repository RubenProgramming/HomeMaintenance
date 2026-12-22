import { euro } from '../utils/geld'
import { useContext, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  CheckIcon,
  ClockIcon,
  InformationCircleIcon,
  LinkIcon,
  ArrowTopRightOnSquareIcon,
  MapPinIcon,
  PencilSquareIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/20/solid'
import { archiveAsset, getAsset, getLabels, getLogs, getTasks, restoreAsset } from '../api'
import { bewaard, useApi } from '../hooks/useApi'
import { useTaakActies } from '../hooks/useTaakActies'
import { formatDatum } from '../utils/datum'
import { hostnaam } from '../utils/links'
import { ruimteTekst } from '../utils/ruimtes'
import { AppContext } from '../ui/appContext'
import Kop from '../ui/Kop'
import ApparaatTegel from '../ui/ApparaatTegel'
import { iconenPerCategorie } from '../ui/categorieIconen'
import Popmenu from '../ui/Popmenu'
import KlusKaart from '../ui/KlusKaart'
import TaakRij from '../ui/TaakRij'
import TaakPanelen from '../ui/TaakPanelen'
import ApparaatSheet from '../ui/ApparaatSheet'
import TaakSheet from '../ui/TaakSheet'
import LogSheet, { LogVerwijderenSheet } from '../ui/LogSheet'
import OnderhoudKiezer from '../ui/OnderhoudKiezer'
import HandleidingKaart from '../ui/HandleidingKaart'
import ApparaatBestanden from '../ui/ApparaatBestanden'
import LogFotos from '../ui/LogFotos'
import DefinitiefVerwijderenSheet from '../ui/DefinitiefVerwijderenSheet'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'
import '../ui/Lijst.css'
import './ApparaatDetail.css'

const KORT = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' })

// Eén apparaat. Wat je hier komt doen staat bovenaan: de taken.
// Desktop: taken en logboek links, gegevens rechts. Mobiel: alles onder elkaar.
function ApparaatDetail() {
  const { id } = useParams() // het :id uit de URL /apparaten/:id
  const { versie } = useContext(AppContext)
  const navigate = useNavigate()

  // Drie collecties, drie verzoeken. De backend heeft (nog) geen /assets/{id}/tasks,
  // dus we halen alle taken op en filteren.
  const { data: geladen, traag, fout, herlaad } = useApi(
    () =>
      Promise.all([getAsset(id), getTasks(), getLogs(id), getLabels('categories')]).then(
        ([apparaat, taken, logs, categorieen]) => ({
          apparaat,
          taken: taken.filter((t) => t.assetId === id),
          logs,
          categorieen,
        }),
      ),
    `${id}-${versie}`,
    { bewaar: `apparaat:${id}` },
  )
  // Eerste keer op dit apparaat? Mijn huis kende het al (naam, taken, handleiding): dat meteen tonen,
  // het logboek komt erbij zodra het binnen is. Zo is er geen leeg scherm tussen de pagina's.
  const data = geladen ?? vanMijnHuis(id)
  const { acties, panelen } = useTaakActies(herlaad) // afvinken, uitstellen, bewerken, … (⋯-menu per taak)
  const [open, setOpen] = useState(null) // 'bewerken' (apparaat) | 'taak' (nieuwe taak)
  const [actieFout, setActieFout] = useState(null)
  // Logboek: 'nieuw' | { bewerken: log } | { verwijderen: log }. Los van `open` hierboven,
  // zodat de logboek-sheets en de taak-sheets elkaar niet in de weg zitten.
  const [logOpen, setLogOpen] = useState(null)

  // Terug naar waar je vandaan kwam: Mijn huis, of het archief bij een gearchiveerd apparaat
  const uitArchief = Boolean(data?.apparaat.archivedAt)
  const terug = uitArchief ? ['/archief', 'Archief'] : ['/', 'Mijn huis']

  if (fout && !geladen) return <><Kop titel="Apparaat" terug={terug} /><LijstFout melding={fout} opnieuw={herlaad} /></>
  if (!data) return <><Kop titel=" " terug={terug} />{traag && <LijstLaden rijen={3} />}</>

  const { apparaat, taken, categorieen } = data
  const logs = data.logs ?? [] // null: nog onderweg (zie vanMijnHuis)
  const logsBinnen = data.logs !== null
  const icoon = iconenPerCategorie(categorieen)[apparaat.category?.toLowerCase()]
  const gearchiveerd = apparaat.archivedAt !== null
  const takenPerId = Object.fromEntries(taken.map((t) => [t._id, t]))
  const gesorteerd = [...taken].sort((a, b) => new Date(a.nextDue) - new Date(b.nextDue))
  const overige = gearchiveerd ? gesorteerd : gesorteerd.slice(1)
  const kosten = logs.filter((log) => log.cost != null)
  const totaal = kosten.reduce((som, log) => som + log.cost, 0)
  // Los onderhoud heeft een eigen titel; een afvinking toont de naam van de taak
  const logTitel = (log) => log.title ?? takenPerId[log.taskId]?.title ?? 'Onderhoud'
  // Per taak de laatste keer dat hij gedaan is (logs komen nieuwste eerst)
  const laatstPerTaak = {}
  for (const log of logs) if (log.taskId && !laatstPerTaak[log.taskId]) laatstPerTaak[log.taskId] = log.doneAt
  // Lege gegevens laten we weg: alleen wat je weet, is snel te scannen
  const gegevens = [
    ['Merk', apparaat.brand],
    ['Model', apparaat.model],
    ['Geplaatst', apparaat.installedAt && formatDatum(apparaat.installedAt)],
    ...Object.entries(apparaat.specs ?? {}).map(([sleutel, waarde]) => [sleutel, String(waarde)]),
  ].filter(([, waarde]) => waarde)

  // Archiveren vraagt niet om bevestiging: de pagina blijft staan met een knop "Terugzetten"
  async function actie(functie) {
    setActieFout(null)
    try {
      await functie(id)
      herlaad()
    } catch (err) {
      setActieFout(err.message)
    }
  }

  return (
    <>
      <Kop
        voor={<ApparaatTegel groot icoon={icoon} categorie={apparaat.category} naam={apparaat.name} />}
        titel={apparaat.name}
        terug={terug}
        onder={
          <span className="apparaat__labels">
            <span><MapPinIcon aria-hidden />{ruimteTekst(apparaat)}</span>
            {apparaat.category && <span><TagIcon aria-hidden />{apparaat.category}</span>}
          </span>
        }
      >
        {!gearchiveerd && (
          <>
            {/* Op mobiel zit Bewerken in het menu, zodat de titel ruimte heeft */}
            <button type="button" className="btn alleen-breed" onClick={() => setOpen('bewerken')}>
              <PencilSquareIcon aria-hidden />
              Bewerken
            </button>
            <Popmenu
              label="Meer acties voor dit apparaat"
              items={[
                { label: 'Bewerken', icoon: PencilSquareIcon, onKies: () => setOpen('bewerken') },
                { label: 'Archiveren', icoon: ArchiveBoxIcon, onKies: () => actie(archiveAsset) },
              ]}
            />
          </>
        )}
      </Kop>

      {gearchiveerd && (
        <div className="banner">
          <span>Gearchiveerd op {formatDatum(apparaat.archivedAt)}. De taken staan stil.</span>
          <div className="banner__knoppen">
            <button type="button" className="btn btn--weg" onClick={() => setOpen('definitief')}>
              <TrashIcon aria-hidden />
              Definitief verwijderen
            </button>
            <button type="button" className="btn" onClick={() => actie(restoreAsset)}>
              <ArrowUturnLeftIcon aria-hidden />
              Terugzetten
            </button>
          </div>
        </div>
      )}
      {actieFout && <p className="formfout apparaat__fout">{actieFout}</p>}

      <div className="apparaat">
        <div className="apparaat__hoofd">
          <section className="sectie" aria-labelledby="kop-taken">
            <div className="sectie__kop">
              <h2 id="kop-taken">
                <span className="sectie__icoon"><WrenchScrewdriverIcon aria-hidden /></span>
                Onderhoud
                {taken.length > 0 && <span className="groep__aantal cijfers">{taken.length}</span>}
              </h2>
              {!gearchiveerd && (
                <button type="button" className="btn btn--stil" onClick={() => setOpen('taak')}>
                  <PlusIcon aria-hidden />
                  Taak
                </button>
              )}
            </div>
            {taken.length === 0 ? (
              gearchiveerd ? (
                <div className="lijst lijst-leeg">Geen taken.</div>
              ) : (
                // Nog geen onderhoud: meteen voorstellen doen in plaats van alleen "onvolledig" melden
                <div className="lijst apparaat__kiezer">
                  <OnderhoudKiezer key={apparaat._id} apparaat={apparaat} onKlaar={herlaad} />
                </div>
              )
            ) : (
              <div className="apparaat__taken">
                {/* De eerstvolgende klus als kaart met Klaar, de rest als lijst: elke klus staat er één keer */}
                {!gearchiveerd && (
                  <KlusKaart
                    key={`${gesorteerd[0]._id}-${gesorteerd[0].nextDue}`}
                    taak={gesorteerd[0]}
                    apparaat={apparaat}
                    acties={acties}
                    laatst={laatstPerTaak[gesorteerd[0]._id] && `laatst ${KORT.format(new Date(laatstPerTaak[gesorteerd[0]._id]))}`}
                  />
                )}
                {overige.length > 0 && (
                  <div className="lijst">
                    {overige.map((taak, i) => (
                      <TaakRij
                        key={`${taak._id}-${taak.nextDue}`}
                        taak={taak}
                        index={i}
                        opApparaat
                        laatst={laatstPerTaak[taak._id]}
                        uit={gearchiveerd}
                        acties={acties}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <div className="apparaat__naslag">
            {/* Handleiding en links direct onder het onderhoud: die heb je nodig bij de klus zelf */}
            {apparaat.links?.length > 0 && (
              <ul className="apparaat__links" aria-label="Handleiding en links">
                {apparaat.links.map((link) => (
                  <li key={link.url}>
                    {/* Nieuw tabblad; noopener: de geopende site kan niet bij deze app */}
                    <a href={link.url} target="_blank" rel="noopener noreferrer">
                      <LinkIcon aria-hidden />
                      <span>{link.label || hostnaam(link.url)}</span>
                      <ArrowTopRightOnSquareIcon aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            )}

            <HandleidingKaart apparaat={apparaat} taken={taken} gearchiveerd={gearchiveerd} onGewijzigd={herlaad} />
          </div>

          <section className="sectie" aria-labelledby="kop-logboek">
            <div className="sectie__kop">
              <h2 id="kop-logboek">
                <span className="sectie__icoon"><ClockIcon aria-hidden /></span>
                Logboek
                {logs.length > 0 && <span className="groep__aantal cijfers">{logs.length}</span>}
              </h2>
              {!gearchiveerd && (
                <button type="button" className="btn btn--stil" onClick={() => setLogOpen('nieuw')}>
                  <PlusIcon aria-hidden />
                  Vastleggen
                </button>
              )}
            </div>
            {kosten.length > 0 && <p className="logboek__totaal cijfers">{euro(totaal, { rond: totaal % 100 === 0 })} aan kosten in totaal</p>}
            {!logsBinnen ? null : logs.length === 0 ? (
              <p className="sectie__leeg">Nog niets uitgevoerd.</p>
            ) : (
              <ol className="logboek">
                {logs.map((log) => {
                  const los = !log.taskId // los onderhoud (reparatie e.d.) of een afgevinkte taak?
                  return (
                    <li key={log._id} className={`logboek__regel ${los ? 'logboek__regel--los' : ''}`}>
                      <span className="logboek__punt" aria-hidden>
                        {los ? <WrenchScrewdriverIcon /> : <CheckIcon />}
                      </span>
                      <div className="logboek__tekst">
                        <span className="logboek__titel">{logTitel(log)}</span>
                        <span className="logboek__extra cijfers">
                          {formatDatum(log.doneAt)}
                          {log.performedBy && ` · ${log.performedBy}`}
                        </span>
                        {log.notes && <p className="logboek__notitie">{log.notes}</p>}
                        {log.attachments?.length > 0 && <LogFotos fotos={log.attachments} />}
                      </div>
                      {log.cost !== null && log.cost !== undefined && <span className="tag logboek__kosten cijfers">{euro(log.cost, { rond: log.cost % 100 === 0 })}</span>}
                      {!gearchiveerd && (
                        <div className="logboek__acties">
                          <Popmenu
                            label={`Acties voor ${logTitel(log)} van ${formatDatum(log.doneAt)}`}
                            items={[
                              { label: 'Bewerken', icoon: PencilSquareIcon, onKies: () => setLogOpen({ bewerken: log }) },
                              { label: 'Verwijderen', icoon: TrashIcon, onKies: () => setLogOpen({ verwijderen: log }) },
                            ]}
                          />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        </div>

        <aside className="apparaat__zij">
          <section className="sectie" aria-labelledby="kop-gegevens">
            <div className="sectie__kop">
              <h2 id="kop-gegevens">
                <span className="sectie__icoon"><InformationCircleIcon aria-hidden /></span>
                Gegevens
              </h2>
            </div>
            {gegevens.length === 0 ? (
              <p className="sectie__leeg">
                Nog geen merk, model of specificaties.{' '}
                {!gearchiveerd && (
                  <button type="button" className="link-knop" onClick={() => setOpen('bewerken')}>Toevoegen</button>
                )}
              </p>
            ) : (
              <dl className="gegevens">
                {gegevens.map(([label, waarde]) => (
                  <Gegeven key={label} label={label} waarde={waarde} />
                ))}
              </dl>
            )}
          </section>

          <ApparaatBestanden apparaat={apparaat} gearchiveerd={gearchiveerd} onGewijzigd={herlaad} />
        </aside>
      </div>

      {open === 'bewerken' && (
        <ApparaatSheet apparaat={apparaat} onOpgeslagen={herlaad} onSluit={() => setOpen(null)} />
      )}
      {open === 'taak' && <TaakSheet apparaat={apparaat} onOpgeslagen={herlaad} onSluit={() => setOpen(null)} />}
      <TaakPanelen {...panelen} />
      {open === 'definitief' && (
        <DefinitiefVerwijderenSheet
          apparaat={apparaat}
          onVerwijderd={() => navigate('/archief', { replace: true })}
          onSluit={() => setOpen(null)}
        />
      )}
      {logOpen === 'nieuw' && (
        <LogSheet apparaatId={id} onOpgeslagen={herlaad} onSluit={() => setLogOpen(null)} />
      )}
      {logOpen?.bewerken && (
        <LogSheet
          log={logOpen.bewerken}
          taakTitel={takenPerId[logOpen.bewerken.taskId]?.title}
          onOpgeslagen={herlaad}
          onSluit={() => setLogOpen(null)}
        />
      )}
      {logOpen?.verwijderen && (
        <LogVerwijderenSheet
          log={logOpen.verwijderen}
          titel={logTitel(logOpen.verwijderen)}
          onVerwijderd={herlaad}
          onSluit={() => setLogOpen(null)}
        />
      )}
    </>
  )
}

// Wat Mijn huis al van dit apparaat weet, of null. logs: null = nog niet bekend.
function vanMijnHuis(id) {
  const huis = bewaard('huis')
  const apparaat = huis?.apparaten.find((a) => a._id === id)
  if (!apparaat) return null
  return {
    apparaat,
    taken: huis.taken.filter((t) => t.assetId === id),
    logs: null,
    categorieen: huis.categorieen,
  }
}

function Gegeven({ label, waarde }) {
  return (
    <div className="gegevens__rij">
      <dt>{label}</dt>
      <dd>{waarde}</dd>
    </div>
  )
}

export default ApparaatDetail
