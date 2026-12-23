import { ExclamationCircleIcon } from '@heroicons/react/20/solid'
import { datumLabel } from '../../utils/datum'
import ApparaatTegel from '../../ui/ApparaatTegel'
import '../../ui/HuisTegel.css'

// Status van een apparaat, op basis van zijn eerstvolgende taak.
// telaat | week | maand | later (uit utils/datum urgentie) of 'leeg' (nog geen onderhoud).
// De volle kleur is voor de Klaar-kaart erboven. Een tegel die te laat is, krijgt dezelfde lichte tint
// als een rij in de planning, met een uitroepteken bij de datum.
function statusTekst(status, taak) {
  if (status === 'leeg') return 'Geen onderhoud'
  if (status === 'later') return 'In orde'
  return datumLabel(taak.nextDue)
}

// Eén apparaat als tegel op Mijn huis. Tik = het apparaatpaneel.
// - apparaat, icoon (sleutel uit categorieIconen)
// - taak: de eerstvolgende taak (of null), status: zie hierboven
// - extra: hoeveel andere taken er ook nu spelen (te laat of deze week), voor een "+1"
// - index: voor de gestaffelde inloop-animatie
function HuisTegel({ apparaat, icoon, taak, status, extra = 0, index = 0, onOpen }) {
  return (
    <button
      type="button"
      className={`huistegel huistegel--${status} ${apparaat.archivedAt ? 'huistegel--archief' : ''}`}
      style={{ '--i': Math.min(index, 12) }}
      onClick={() => onOpen(apparaat)}
    >
      <span className="huistegel__boven">
        <ApparaatTegel icoon={icoon} categorie={apparaat.category} naam={apparaat.name} />
        {extra > 0 && <span className="huistegel__extra">+{extra}</span>}
      </span>
      <span className="huistegel__naam serif">{apparaat.name}</span>
      {apparaat.archivedAt ? (
        <span className="huistegel__detail">Gearchiveerd</span>
      ) : (
        <>
          <span className="huistegel__status">
            {status === 'telaat' && <ExclamationCircleIcon aria-hidden />}
            {statusTekst(status, taak)}
          </span>
          <span className="huistegel__detail">{taak ? taak.title : 'Tik om toe te voegen'}</span>
        </>
      )}
    </button>
  )
}

export default HuisTegel
