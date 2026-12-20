import { euro } from '../utils/geld'
import { BanknotesIcon, ClockIcon, PuzzlePieceIcon, WrenchScrewdriverIcon } from '@heroicons/react/20/solid'
import { datumLabel, formatDatum, urgentie } from '../utils/datum'
import { STATUS } from './status'
import './ApparaatStatus.css'

const KORT = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' })

// "Hoe staat dit apparaat ervoor?" in één oogopslag, bovenaan de apparaatpagina:
// - de eerstvolgende taak, in de kleur en met het icoon van zijn urgentie (zie status.js)
// - drie kerncijfers: aantal taken, laatst onderhouden, totale kosten
// logs: null = nog onderweg; dan blijven "Laatst" en "Kosten" even leeg (geen "—" dat daarna verspringt)
function ApparaatStatus({ taken, logs }) {
  const volgende = [...taken].sort((a, b) => new Date(a.nextDue) - new Date(b.nextDue))[0]
  const bekend = logs !== null
  const laatste = logs?.[0] // logs komen nieuwste eerst van de backend
  const kosten = (logs ?? []).reduce((som, log) => som + (log.cost ?? 0), 0)
  const kostenBekend = (logs ?? []).some((log) => log.cost != null) // € 0 is ook een bedrag

  return (
    <div className="status-kaart">
      {volgende ? <Volgende taak={volgende} /> : (
        <div className="status-kaart__volgende status-kaart__volgende--info">
          <PuzzlePieceIcon aria-hidden />
          <div>
            <span className="status-kaart__label">Nog geen onderhoud ingesteld</span>
            <strong>Kies hieronder wat erbij hoort</strong>
          </div>
        </div>
      )}

      <dl className="status-kaart__cijfers">
        <Cijfer icoon={WrenchScrewdriverIcon} label="Taken" waarde={taken.length} />
        <Cijfer
          icoon={ClockIcon}
          label="Laatst"
          waarde={!bekend ? ' ' : laatste ? KORT.format(new Date(laatste.doneAt)) : '—'}
          titel={laatste && formatDatum(laatste.doneAt)}
        />
        <Cijfer icoon={BanknotesIcon} label="Kosten" waarde={!bekend ? ' ' : kostenBekend ? euro(kosten, { rond: kosten % 100 === 0 }) : '—'} />
      </dl>
    </div>
  )
}

function Volgende({ taak }) {
  const status = STATUS[urgentie(taak.nextDue)]
  const Icoon = status.icoon
  return (
    <div className={`status-kaart__volgende ${status.toon ? `status-kaart__volgende--${status.toon}` : ''}`}>
      <Icoon aria-hidden />
      <div>
        <span className="status-kaart__label">Volgende onderhoud</span>
        <strong>{taak.title}</strong>
      </div>
      <span className="status-kaart__wanneer cijfers" title={formatDatum(taak.nextDue)}>
        {datumLabel(taak.nextDue)}
      </span>
    </div>
  )
}

function Cijfer({ icoon: Icoon, label, waarde, titel }) {
  return (
    <div className="status-kaart__cijfer" title={titel}>
      <dt>
        <Icoon aria-hidden />
        {label}
      </dt>
      <dd className="cijfers">{waarde}</dd>
    </div>
  )
}

export default ApparaatStatus
