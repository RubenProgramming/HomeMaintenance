import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  ChevronRightIcon,
  ForwardIcon,
  LinkIcon,
  PlusIcon,
} from '@heroicons/react/20/solid'
import { datumLabel, interval, urgentie } from '../utils/datum'
import { hostnaam } from '../utils/links'
import { ruimteTekst } from '../utils/ruimtes'
import Sheet from './Sheet'
import ApparaatTegel from './ApparaatTegel'
import './ApparaatPaneel.css'

// Wat je ziet als je op een tegel tikt: alles om dit apparaat te onderhouden, zonder de pagina te verlaten.
// - de eerstvolgende klus met de grote knop "Klaar"
// - de handleiding en andere links
// - de overige taken (tik = taakdetail)
// - door naar de apparaatpagina voor logboek, gegevens en bewerken
// Props: apparaat, icoon, taken (van dit apparaat), acties (useTaakActies), onTaakToevoegen, onSluit
function ApparaatPaneel({ apparaat, icoon, taken, acties, onTaakToevoegen, onSluit }) {
  const navigate = useNavigate()
  const [bezig, setBezig] = useState(false)
  const gesorteerd = [...taken].sort((a, b) => new Date(a.nextDue) - new Date(b.nextDue))
  const [eerste, ...overige] = gesorteerd
  const status = eerste ? urgentie(eerste.nextDue) : null
  const toon = status === 'telaat' ? 'telaat' : status === 'week' ? 'week' : 'rustig'
  const meta = [ruimteTekst(apparaat), [apparaat.brand, apparaat.model].filter(Boolean).join(' ')].filter(Boolean)

  async function klaar() {
    setBezig(true)
    await acties.afvinken(eerste)
    setBezig(false)
  }

  return (
    <Sheet titel={apparaat.name} onSluit={onSluit} focusVeld={false}>
      {({ sluit }) => (
        <div className="paneel">
          <div className="paneel__kop">
            <ApparaatTegel icoon={icoon} categorie={apparaat.category} naam={apparaat.name} groot />
            <span className="paneel__meta">{meta.join(' · ') || apparaat.category}</span>
          </div>

          {eerste ? (
            <section className={`paneel__klus paneel__klus--${toon}`} aria-label="Volgende klus">
              <span className="paneel__klus-label">
                Volgende klus · <strong>{datumLabel(eerste.nextDue)}</strong>
              </span>
              <button type="button" className="paneel__klus-titel serif" onClick={() => acties.openen(eerste, apparaat)}>
                {eerste.title}
                <ChevronRightIcon aria-hidden />
              </button>
              <span className="paneel__klus-interval">{interval(eerste.every, eerste.unit)}</span>
              <div className="paneel__knoppen">
                <button type="button" className="paneel__klaar" onClick={klaar} disabled={bezig}>
                  <CheckIcon aria-hidden />
                  {bezig ? 'Afvinken…' : 'Klaar'}
                </button>
                <button type="button" className="paneel__later" onClick={() => acties.uitstellen(eerste)}>
                  <ForwardIcon aria-hidden />
                  Later
                </button>
              </div>
            </section>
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
