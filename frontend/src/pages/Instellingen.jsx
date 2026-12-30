import { useContext } from 'react'
import { Link, useLocation } from 'react-router'
import { ArchiveBoxIcon, BanknotesIcon, BellIcon, ComputerDesktopIcon, DevicePhoneMobileIcon, MapPinIcon, MoonIcon, SunIcon, SwatchIcon, TagIcon, UserIcon, UsersIcon } from '@heroicons/react/20/solid'
import { useMelding } from '../hooks/useMelding'
import { AppContext } from '../ui/appContext'
import { ThemaContext } from '../ui/themaContext'
import Kop from '../ui/Kop'
import LabelBeheer from '../ui/LabelBeheer'
import PushInstelling from '../ui/PushInstelling'
import WidgetInstelling from '../modules/huis/widget/WidgetInstelling'
import HuishoudenInstelling from '../ui/HuishoudenInstelling'
import BackupInstelling from '../ui/BackupInstelling'
import Melding from '../ui/Melding'
import Rij from '../ui/Rij'
import './Instellingen.css'

const THEMAS = [
  { waarde: 'systeem', label: 'Systeem', icoon: ComputerDesktopIcon },
  { waarde: 'licht', label: 'Licht', icoon: SunIcon },
  { waarde: 'donker', label: 'Donker', icoon: MoonIcon },
]

// Kwam je van een beginpagina, dan staat die naam bij terug
const NAMEN = { '/': 'Mijn huis', '/financien': 'Mijn financiën' }

// Instellingen: Mijn situatie, thema, huishouden, meldingen, de widget, de lijsten met ruimtes en categorieën, en de back-up.
// Hernoemen past de apparaten mee aan; verwijderen verplaatst ze eerst.
function Instellingen() {
  const { thema, setThema } = useContext(ThemaContext)
  const { huishouden } = useContext(AppContext)
  const samen = huishouden?.members.length > 1
  const { melding, toon, sluit, ongedaan } = useMelding()
  const van = useLocation().state?.van ?? '/'

  return (
    <>
      <Kop titel="Instellingen" terug={[van, NAMEN[van] ?? 'Terug']} />

      <section className="instelling" aria-labelledby="kop-situatie">
        <div className="instelling__uitleg">
          <h2 id="kop-situatie"><UserIcon aria-hidden />Over jou</h2>
          <p>Je vult het één keer in. Onder andere Toeslagen rekent ermee.</p>
        </div>
        <div className="lijst">
          <Rij titel="Mijn situatie" naar="/instellingen/situatie" meta="Partner, woning en gezin" />
        </div>
      </section>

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

      <section className="instelling" aria-labelledby="kop-huishouden">
        <div className="instelling__uitleg">
          <h2 id="kop-huishouden"><UsersIcon aria-hidden />Huishouden</h2>
          <p>Samen gebruik je dezelfde apparaten en hetzelfde onderhoud. Je geld blijft van jezelf, tot je er iets van deelt.</p>
        </div>
        <HuishoudenInstelling toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-meldingen">
        <div className="instelling__uitleg">
          <h2 id="kop-meldingen"><BellIcon aria-hidden />Meldingen</h2>
          <p>Om 08:00, als er die dag iets moet of iets te laat is. En twee weken voordat je een contract moet opzeggen.</p>
        </div>
        <PushInstelling toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-widget">
        <div className="instelling__uitleg">
          <h2 id="kop-widget"><DevicePhoneMobileIcon aria-hidden />Widget</h2>
          <p>Het onderhoud dat te laat is of deze week moet, op het beginscherm van je iPhone.</p>
        </div>
        <WidgetInstelling toon={toon} />
      </section>

      <section className="instelling" aria-labelledby="kop-namen">
        <div className="instelling__uitleg">
          <h2 id="kop-namen"><TagIcon aria-hidden />Ruimtes en categorieën</h2>
          <p>Tik op een naam om hem te hernoemen. Kies je een naam die al bestaat, dan worden ze samengevoegd.</p>
        </div>
        <div className="instelling__lijsten">
          <LabelBeheer titel="Ruimtes" icoon={MapPinIcon} soort="rooms" enkelvoud="ruimte" verplaatsenVerplicht toon={toon} />
          <LabelBeheer
            titel="Categorieën apparaten"
            icoon={TagIcon}
            uitleg="Het icoon zie je terug bij elk apparaat in die categorie."
            soort="categories"
            enkelvoud="categorie"
            verplaatsenVerplicht={false}
            metIcoon
            toon={toon}
          />
          <LabelBeheer titel="Categorieën vaste lasten" icoon={BanknotesIcon} soort="contract-categories" enkelvoud="categorie" verplaatsenVerplicht={false} item={['contract', 'contracten']} toon={toon} />
        </div>
      </section>

      <section className="instelling" aria-labelledby="kop-backup">
        <div className="instelling__uitleg">
          <h2 id="kop-backup"><ArchiveBoxIcon aria-hidden />Back-up</h2>
          <p>Alles in één bestand, ook je documenten en foto's. {samen && 'De financiën van je huisgenoot zitten er niet in. '}Er zit geen wachtwoord op, dus bewaar het op een veilige plek.</p>
        </div>
        <BackupInstelling toon={toon} />
      </section>

      <p className="instelling__voet">
        Je rekeningen beheer je bij <Link to="/financien/vermogen">Vermogen</Link>.
      </p>

      <Melding melding={melding} ongedaan={ongedaan} sluit={sluit} />
    </>
  )
}

export default Instellingen
