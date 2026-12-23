import { useNavigate } from 'react-router'
import {
  ArrowTopRightOnSquareIcon,
  ChevronRightIcon,
  LinkIcon,
  PlusIcon,
} from '@heroicons/react/20/solid'
import { datumLabel, urgentie } from '../../utils/datum'
import { hostnaam } from './links'
import { ruimteTekst } from './ruimtes'
import Sheet from '../../ui/Sheet'
import ApparaatTegel from '../../ui/ApparaatTegel'
import KlusKaart from './KlusKaart'
import './ApparaatPaneel.css'

// Wat je ziet als je op een tegel tikt: alles om dit apparaat te onderhouden, zonder de pagina te verlaten.
// - de eerstvolgende klus met de grote knop "Klaar" (KlusKaart)
// - de handleiding en andere links
// - de overige taken (tik = taakdetail)
// - door naar de apparaatpagina voor logboek, gegevens en bewerken
// Props: apparaat, icoon, taken (van dit apparaat), acties (useTaakActies), onTaakToevoegen, onSluit
function ApparaatPaneel({ apparaat, icoon, taken, acties, onTaakToevoegen, onSluit }) {
  const navigate = useNavigate()
  const gesorteerd = [...taken].sort((a, b) => new Date(a.nextDue) - new Date(b.nextDue))
  const [eerste, ...overige] = gesorteerd
  const meta = [ruimteTekst(apparaat), [apparaat.brand, apparaat.model].filter(Boolean).join(' ')].filter(Boolean)

  return (
    <Sheet titel={apparaat.name} onSluit={onSluit} focusVeld={false}>
      {({ sluit }) => (
        <div className="paneel">
          <div className="paneel__kop">
            <ApparaatTegel icoon={icoon} categorie={apparaat.category} naam={apparaat.name} groot />
            <span className="paneel__meta">{meta.join(' · ') || apparaat.category}</span>
          </div>

          {eerste ? (
            <KlusKaart key={`${eerste._id}-${eerste.nextDue}`} taak={eerste} apparaat={apparaat} acties={acties} />
          ) : (
            <section className="paneel__leeg">
              <strong className="serif">Nog geen onderhoud</strong>
              <span>Zonder taak krijg je nooit een seintje voor dit apparaat.</span>
              <button
                type="button"
                className="btn btn--primair"
                onClick={() => {
                  sluit()
                  onTaakToevoegen(apparaat)
                }}
              >
                <PlusIcon aria-hidden />
                Onderhoud toevoegen
              </button>
            </section>
          )}

          {apparaat.links?.length > 0 && (
            <ul className="paneel__links" aria-label="Handleiding en links">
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

          {overige.length > 0 && (
            <section className="paneel__overig">
              <h3 className="paneel__sub">Ook bij dit apparaat</h3>
              <ul>
                {overige.map((taak) => (
                  <li key={taak._id}>
                    <button type="button" onClick={() => acties.openen(taak, apparaat)}>
                      <span className="paneel__taak">{taak.title}</span>
                      <span className={`paneel__datum paneel__datum--${urgentie(taak.nextDue)}`}>{datumLabel(taak.nextDue)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="paneel__voet">
            {eerste && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  sluit()
                  onTaakToevoegen(apparaat)
                }}
              >
                <PlusIcon aria-hidden />
                Taak
              </button>
            )}
            <button type="button" className="btn btn--stil paneel__meer" onClick={() => navigate(`/apparaten/${apparaat._id}`)}>
              Logboek, gegevens en bewerken
              <ChevronRightIcon aria-hidden />
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

export default ApparaatPaneel
