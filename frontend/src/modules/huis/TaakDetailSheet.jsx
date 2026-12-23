import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowPathIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  DocumentTextIcon,
  LinkIcon,
  ForwardIcon,
  PencilSquareIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/20/solid'
import { getLogs, handleidingBron } from './api'
import { useApi } from '../../hooks/useApi'
import { datumLabel, formatDatum, interval, urgentie } from '../../utils/datum'
import { euro } from '../../utils/geld'
import { STATUS } from './status'
import { hostnaam } from './links'
import { ruimteTekst } from './ruimtes'
import Sheet from '../../ui/Sheet'
import ApparaatTegel from '../../ui/ApparaatTegel'
import Stappen from './Stappen'
import './TaakDetailSheet.css'

// pdf.js pas laden als je de handleiding opent
const PdfLezer = lazy(() => import('../../ui/PdfLezer'))

// Eén taak in één oogopslag, als je op een taakrij tikt:
// status (kleur + icoon), het apparaat, de kerngegevens, de geschiedenis van deze taak,
// en alle acties als grote knoppen in plaats van verstopt achter ⋯.
// acties: uit useTaakActies. apparaat: optioneel (op de apparaatpagina zelf niet nodig).
function TaakDetailSheet({ taak, apparaat, acties, onSluit }) {
  const navigate = useNavigate()
  const { data: logs } = useApi(
    () => getLogs(taak.assetId).then((alle) => alle.filter((l) => l.taskId === taak._id)),
    taak._id,
    { bewaar: `logs-taak:${taak._id}` },
  )
  const status = STATUS[urgentie(taak.nextDue)]
  const StatusIcoon = status.icoon
  const laatste = logs?.[0]
  // Uitleg hier meteen toevoegen of aanpassen, zonder het hele bewerkformulier
  const [uitleg, setUitleg] = useState(taak.notes ?? '')
  const [schrijven, setSchrijven] = useState(false)
  const [concept, setConcept] = useState('')
  const [bezig, setBezig] = useState(false)
  const [lezen, setLezen] = useState(false)

  function begin() {
    setConcept(uitleg)
    setSchrijven(true)
  }
  async function bewaar() {
    setBezig(true)
    if (await acties.uitlegOpslaan(taak, concept)) {
      setUitleg(concept.trim())
      setSchrijven(false)
    }
    setBezig(false)
  }

  return (
    <>
      <Sheet
        titel="Taak"
        onSluit={onSluit}
        focusVeld={false}
        voet={({ sluit }) => (
          <div className="taakdetail__knoppen">
            <button
              type="button"
              className="btn btn--primair taakdetail__klaar"
              onClick={async () => (await acties.afvinken(taak)) && sluit()}
            >
              <CheckIcon aria-hidden />
              Klaar
            </button>
            <button type="button" className="btn" onClick={() => acties.uitstellen(taak)}>
              <ForwardIcon aria-hidden />
              Later
            </button>
            <button type="button" className="btn" onClick={() => acties.bewerken(taak, apparaat)}>
              <PencilSquareIcon aria-hidden />
              Bewerken
            </button>
            <button type="button" className="btn btn--weg" onClick={async () => (await acties.verwijderen(taak)) && sluit()}>
              <TrashIcon aria-hidden />
              Verwijderen
            </button>
          </div>
        )}
      >
        <div className="taakdetail">
          <span className={`taakdetail__status ${status.toon ? `taakdetail__status--${status.toon}` : ''}`}>
            <StatusIcoon aria-hidden />
            {status.titel} · {datumLabel(taak.nextDue)}
          </span>
          <h3 className="taakdetail__titel">{taak.title}</h3>

          {apparaat && (
            <button type="button" className="taakdetail__apparaat" onClick={() => navigate(`/apparaten/${apparaat._id}`)}>
              <ApparaatTegel categorie={apparaat.category} naam={apparaat.name} />
              <span>
                <strong>{apparaat.name}</strong>
                <span>{ruimteTekst(apparaat)}</span>
              </span>
              <ChevronRightIcon aria-hidden />
            </button>
          )}

          {schrijven ? (
            <div className="taakdetail__uitleg">
              <label className="veld">
                <span className="veld__label">
                  <DocumentTextIcon aria-hidden />
                  Wat moet er gebeuren? <small>elke stap op een eigen regel</small>
                </span>
                <textarea
                  className="invoer"
                  rows={5}
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder={'Bijv.\nStroom eraf\nRooster losschroeven\nFilter vervangen'}
                  autoFocus
                />
              </label>
              <div className="taakdetail__uitleg-knoppen">
                <button type="button" className="btn btn--stil" onClick={() => setSchrijven(false)} disabled={bezig}>
                  Annuleren
                </button>
                <button type="button" className="btn btn--primair" onClick={bewaar} disabled={bezig}>
                  {bezig ? 'Opslaan…' : 'Opslaan'}
                </button>
              </div>
            </div>
          ) : uitleg ? (
            <div className="taakdetail__uitleg">
              <span className="veld__label taakdetail__uitleg-kop">
                <DocumentTextIcon aria-hidden />
                Wat moet er gebeuren
                <button type="button" className="link-knop taakdetail__uitleg-wijzig" onClick={begin}>
                  <PencilIcon aria-hidden />
                  Aanpassen
                </button>
              </span>
              {/* key: na aanpassen opnieuw beginnen met aftikken */}
              <Stappen key={uitleg} tekst={uitleg} />
            </div>
          ) : (
            <button type="button" className="taakdetail__uitleg-nieuw" onClick={begin}>
              <PlusIcon aria-hidden />
              Uitleg toevoegen
              <span>Wat moet er precies gebeuren? Handig voor de volgende keer.</span>
            </button>
          )}

          {taak.manualPage && (
            <button type="button" className="taakdetail__bron" onClick={() => setLezen(true)}>
              <BookOpenIcon aria-hidden />
              <span>Uit de handleiding, p. {taak.manualPage}</span>
              <ChevronRightIcon aria-hidden />
            </button>
          )}

          {taak.links?.length > 0 && (
            <ul className="taakdetail__links">
              {taak.links.map((link) => (
                <li key={link.url}>
                  {/* Nieuw tabblad; noopener: de geopende site kan niet bij deze app */}
                  <a href={link.url} target="_blank" rel="noopener noreferrer">
                    <LinkIcon aria-hidden />
                    <span>{link.label || hostnaam(link.url)}</span>
                    <ChevronRightIcon aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          )}

          <dl className="taakdetail__feiten">
            <Feit icoon={CalendarDaysIcon} label="Volgende keer" waarde={formatDatum(taak.nextDue)} />
            <Feit icoon={ArrowPathIcon} label="Hoe vaak" waarde={interval(taak.every, taak.unit)} />
            <Feit icoon={ClockIcon} label="Laatst gedaan" waarde={laatste ? formatDatum(laatste.doneAt) : logs ? 'Nog niet' : '…'} />
          </dl>

          {logs?.length > 0 && (
            <div className="taakdetail__geschiedenis">
              <span className="veld__label">Geschiedenis</span>
              <ul>
                {logs.slice(0, 5).map((log) => (
                  <li key={log._id} className="cijfers">
                    <CheckIcon aria-hidden />
                    <span>{formatDatum(log.doneAt)}</span>
                    <span className="zwak-tekst">
                      {[log.performedBy, log.cost != null && euro(log.cost, { rond: log.cost % 100 === 0 })].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Sheet>
      {/* Naast de sheet, niet erin: een sheet binnen een sheet valt weg achter de animatie van het paneel */}
      {lezen && (
        <Suspense fallback={null}>
          <PdfLezer bron={handleidingBron(taak.assetId)} pagina={taak.manualPage} handleiding={apparaat?.manual} onSluit={() => setLezen(false)} />
        </Suspense>
      )}
    </>
  )
}

function Feit({ icoon: Icoon, label, waarde }) {
  return (
    <div className="taakdetail__feit">
      <dt>
        <Icoon aria-hidden />
        {label}
      </dt>
      <dd>{waarde}</dd>
    </div>
  )
}

export default TaakDetailSheet
