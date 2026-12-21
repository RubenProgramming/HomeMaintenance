import { useContext } from 'react'
import { Link, useLocation } from 'react-router'
import { ChevronLeftIcon } from '@heroicons/react/24/outline'
import { BellIcon, ComputerDesktopIcon, MapPinIcon, MoonIcon, SunIcon, SwatchIcon, TagIcon, WalletIcon } from '@heroicons/react/20/solid'
import { useMelding } from '../hooks/useMelding'
import { ThemaContext } from '../ui/themaContext'
import Kop from '../ui/Kop'
import LabelBeheer from '../ui/LabelBeheer'
import PushInstelling from '../ui/PushInstelling'
import Melding from '../ui/Melding'
import './Instellingen.css'

const THEMAS = [
  { waarde: 'systeem', label: 'Systeem', icoon: ComputerDesktopIcon },
  { waarde: 'licht', label: 'Licht', icoon: SunIcon },
  { waarde: 'donker', label: 'Donker', icoon: MoonIcon },
]

// Instellingen: thema, en de lijsten met ruimtes en categorieën.
// Hernoemen past de apparaten mee aan; verwijderen verplaatst ze eerst.
function Instellingen() {
  const { thema, setThema } = useContext(ThemaContext)
  const { melding, toon, sluit } = useMelding()
  const van = useLocation().state?.van ?? '/'

  return (
    <>
      <Link to={van} className="terug alleen-mobiel">
        <ChevronLeftIcon aria-hidden />
        {van.startsWith('/financien') ? 'Mijn financiën' : 'Mijn huis'}
      </Link>
      <Kop titel="Instellingen" />

      <section className="instelling" aria-labelledby="kop-weergave">
        <div className="instelling__uitleg">
          <h2 id="kop-weergave"><SwatchIcon aria-hidden />Weergave</h2>
          <p>Systeem volgt de instelling van je apparaat.</p>
        </div>
        <div className="segment" role="radiogroup" aria-labelledby="kop-weergave">
          {THEMAS.map(({ waarde, label, icoon: Icoon }) => (
            <button
              key={waarde}
              type="button"
              role="radio"
              aria-checked={thema === waarde}
              className="segment__optie"
              onClick={() => setThema(waarde)}
            >
              <Icoon aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="instelling" aria-labelledby="kop-meldingen">
        <div className="instelling__uitleg">
          <h2 id="kop-meldingen"><BellIcon aria-hidden />Meldingen</h2>
          <p>Elke ochtend om 08:00 een melding op je telefoon als er die dag iets moet of iets te laat is, en twee weken voordat je een contract moet opzeggen.</p>
        </div>
        <PushInstelling toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-ruimtes">
        <div className="instelling__uitleg">
          <h2 id="kop-ruimtes"><MapPinIcon aria-hidden />Ruimtes</h2>
          <p>Tik op een naam om hem te hernoemen. Dezelfde naam als een andere ruimte voegt ze samen.</p>
        </div>
        <LabelBeheer soort="rooms" enkelvoud="ruimte" verplaatsenVerplicht toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-categorieen">
        <div className="instelling__uitleg">
          <h2 id="kop-categorieen"><TagIcon aria-hidden />Categorieën</h2>
          <p>Optioneel per apparaat. Het icoon zie je terug bij elk apparaat in die categorie.</p>
        </div>
        <LabelBeheer soort="categories" enkelvoud="categorie" verplaatsenVerplicht={false} metIcoon toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-lasten-categorieen">
        <div className="instelling__uitleg">
          <h2 id="kop-lasten-categorieen"><TagIcon aria-hidden />Categorieën vaste lasten</h2>
          <p>Om je vaste lasten te groeperen. Hernoemen past alle contracten aan; dezelfde naam als een andere categorie voegt ze samen.</p>
        </div>
        <LabelBeheer soort="contract-categories" enkelvoud="categorie" verplaatsenVerplicht={false} item={['contract', 'contracten']} toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-rekeningen">
        <div className="instelling__uitleg">
          <h2 id="kop-rekeningen"><WalletIcon aria-hidden />Rekeningen</h2>
          <p>Je rekeningen beheer je bij Mijn financiën, samen met je beleggingen en schulden.</p>
        </div>
        <Link className="btn" to="/financien/vermogen">Naar Vermogen</Link>
      </section>

      <Melding melding={melding} sluit={sluit} />
    </>
  )
}

export default Instellingen
