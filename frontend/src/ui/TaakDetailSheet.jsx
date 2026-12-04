import { useNavigate } from 'react-router'
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  DocumentTextIcon,
  LinkIcon,
  ForwardIcon,
  PencilSquareIcon,
  TrashIcon,
} from '@heroicons/react/20/solid'
import { getLogs } from '../api'
import { useApi } from '../hooks/useApi'
import { datumLabel, formatDatum, interval, urgentie } from '../utils/datum'
import { STATUS } from './status'
import Sheet from './Sheet'
import ApparaatTegel from './ApparaatTegel'
import './TaakDetailSheet.css'

// Eén taak in één oogopslag, als je op een taakrij tikt:
// status (kleur + icoon), het apparaat, de kerngegevens, de geschiedenis van deze taak,
// en alle acties als grote knoppen in plaats van verstopt achter ⋯.
// acties: uit useTaakActies. apparaat: optioneel (op de apparaatpagina zelf niet nodig).
function TaakDetailSheet({ taak, apparaat, acties, onSluit }) {
  const navigate = useNavigate()
  const { data: logs } = useApi(() => getLogs(taak.assetId).then((alle) => alle.filter((l) => l.taskId === taak._id)))
  const status = STATUS[urgentie(taak.nextDue)]
  const StatusIcoon = status.icoon
  const laatste = logs?.[0]

  return (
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
            Afgerond
          </button>
          <button type="button" className="btn" onClick={() => acties.uitstellen(taak)}>
            <ForwardIcon aria-hidden />
            Uitstellen
          </button>
          <button type="button" className="btn" onClick={() => acties.bewerken(taak, apparaat)}>
            <PencilSquareIcon aria-hidden />
            Bewerken
          </button>
          <button type="button" className="btn taakdetail__weg" onClick={async () => (await acties.verwijderen(taak)) && sluit()}>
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
              <span>{apparaat.location}</span>
            </span>
            <ChevronRightIcon aria-hidden />
          </button>
        )}

        {taak.notes && (
          <div className="taakdetail__uitleg">
            <span className="veld__label">
              <DocumentTextIcon aria-hidden />
              Wat moet er gebeuren
            </span>
            <p>{taak.notes}</p>
          </div>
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
                    {[log.performedBy, log.cost != null && `€ ${log.cost}`].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Sheet>
  )
}

// "https://www.youtube.com/watch?v=…" → "youtube.com", als een link geen naam heeft
function hostnaam(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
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
