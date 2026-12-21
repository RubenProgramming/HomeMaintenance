import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { BanknotesIcon, Cog6ToothIcon, HomeIcon, PlusIcon, WalletIcon } from '@heroicons/react/24/outline'
import { useThema } from '../hooks/useThema'
import { ThemaContext } from './themaContext'
import { AppContext } from './appContext'
import RondgangSheet from './RondgangSheet'
import ToevoegenSheet, { ApparaatKiezenSheet } from './ToevoegenSheet'
import TaakSheet from './TaakSheet'
import ContractSheet from './ContractSheet'
import { standaardJaar } from '../utils/belasting'
import { startKlaarAlsLeeg } from '../utils/start'

// Formulier voor de belasting: pas laden als je het opent (zie ook de route in App.jsx)
const PostSheet = lazy(() => import('./PostSheet'))
const LoondienstSheet = lazy(() => import('./LoondienstSheet'))
const RekeningSheet = lazy(() => import('./RekeningSheet'))
import './AppShell.css'

// Vier plekken: Mijn huis (je apparaten en wat er moet), Vaste lasten (contracten,
// verzekeringen, abonnementen), Financiën (inkomen, vermogen en de aangifte) en Instellingen.
// Toevoegen zit in de "+".
const MENU = [
  { naar: '/', label: 'Mijn huis', icoon: HomeIcon },
  { naar: '/lasten', label: 'Vaste lasten', icoon: BanknotesIcon },
  { naar: '/financien', label: 'Financiën', icoon: WalletIcon },
  { naar: '/instellingen', label: 'Instellingen', icoon: Cog6ToothIcon },
]

// Het frame om elke pagina:
// - desktop (≥ 768px): een rustige balk bovenaan, met "Toevoegen" rechts
// - mobiel: een zwevende tabbalk onderin: Mijn huis · Lasten · + · Financiën · Instellingen
// <Outlet /> is de plek waar React Router de huidige pagina invult.
function AppShell() {
  const themaState = useThema()
  const [versie, setVersie] = useState(0)
  const navigate = useNavigate()
  // Welke toevoeg-sheet open is: null | 'kies' | 'rondgang' | 'taak' (apparaat kiezen) | 'contract' | 'loondienst' | 'rekening' | 'belasting' | { taakVoor: apparaat }
  const [toevoegen, setToevoegen] = useState(null)
  const app = useMemo(
    () => ({
      versie,
      ververs: () => setVersie((v) => v + 1),
      openToevoegen: () => setToevoegen('kies'),
      openTaakVoor: (apparaat) => setToevoegen({ taakVoor: apparaat }),
    }),
    [versie],
  )

  // Startscherm weg als de eerste pagina niets hoeft te laden. Laadt hij wel iets, dan wacht
  // het startscherm daarop (useApi meldt zich aan; effecten van de pagina draaien vóór deze).
  useEffect(() => {
    startKlaarAlsLeeg()
  }, [])

  // Sheet dicht: de pagina erachter opnieuw laden, zodat nieuwe apparaten en taken er staan
  function sluitToevoegen() {
    setToevoegen(null)
    app.ververs()
  }

  return (
    <ThemaContext.Provider value={themaState}>
      <AppContext.Provider value={app}>
        <div className="shell">
          <header className="balk">
            <div className="balk__binnen">
              <Link to="/" className="balk__merk" aria-label="Mijn huis">
                <img src="/logo.png" alt="" className="balk__logo" />
                <span className="serif">Mijn huis</span>
              </Link>
              <nav className="balk__menu" aria-label="Hoofdmenu">
                {MENU.map(({ naar, label, icoon: Icoon }) => (
                  // NavLink krijgt automatisch class "active" op de huidige pagina; "end": "/" niet overal actief
                  <NavLink key={naar} to={naar} end={naar === '/'} className="balk__item">
                    <Icoon aria-hidden />
                    {label}
                  </NavLink>
                ))}
                <button type="button" className="btn btn--primair" onClick={app.openToevoegen}>
                  <PlusIcon aria-hidden />
                  Toevoegen
                </button>
              </nav>
            </div>
          </header>

          <main className="shell__inhoud">
            <Outlet />
          </main>

          <nav className="tabbalk" aria-label="Hoofdmenu">
            <NavLink to="/" end className="tabbalk__item">
              <HomeIcon aria-hidden />
              <span>Mijn huis</span>
            </NavLink>
            <NavLink to="/lasten" className="tabbalk__item">
              <BanknotesIcon aria-hidden />
              <span>Lasten</span>
            </NavLink>
            <button type="button" className="tabbalk__plus" onClick={app.openToevoegen} aria-label="Toevoegen">
              <PlusIcon aria-hidden />
            </button>
            <NavLink to="/financien" className="tabbalk__item">
              <WalletIcon aria-hidden />
              <span>Financiën</span>
            </NavLink>
            <NavLink to="/instellingen" className="tabbalk__item">
              <Cog6ToothIcon aria-hidden />
              <span>Instellingen</span>
            </NavLink>
          </nav>

          {toevoegen === 'kies' && <ToevoegenSheet onKies={setToevoegen} onSluit={() => setToevoegen(null)} />}
          {toevoegen === 'rondgang' && <RondgangSheet onSluit={sluitToevoegen} />}
          {toevoegen === 'taak' && (
            <ApparaatKiezenSheet onKies={(apparaat) => setToevoegen({ taakVoor: apparaat })} onSluit={() => setToevoegen(null)} />
          )}
          {toevoegen?.taakVoor && <TaakSheet apparaat={toevoegen.taakVoor} onSluit={sluitToevoegen} />}
          {toevoegen === 'contract' && <ContractSheet onOpgeslagen={() => navigate('/lasten')} onSluit={sluitToevoegen} />}
          {toevoegen === 'loondienst' && (
            <Suspense fallback={null}>
              <LoondienstSheet onOpgeslagen={() => navigate('/financien')} onSluit={sluitToevoegen} />
            </Suspense>
          )}
          {toevoegen === 'rekening' && (
            <Suspense fallback={null}>
              <RekeningSheet onOpgeslagen={() => navigate('/financien/vermogen')} onSluit={sluitToevoegen} />
            </Suspense>
          )}
          {toevoegen === 'belasting' && (
            <Suspense fallback={null}>
              <PostSheet
                jaar={standaardJaar()}
                jaren={[new Date().getFullYear(), new Date().getFullYear() - 1]}
                onOpgeslagen={(post) => navigate(`/financien/aangifte?jaar=${post.year}`)}
                onSluit={sluitToevoegen}
              />
            </Suspense>
          )}
        </div>
      </AppContext.Provider>
    </ThemaContext.Provider>
  )
}

export default AppShell
