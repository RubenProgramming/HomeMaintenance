import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { CheckCircleIcon, Cog6ToothIcon, CurrencyEuroIcon, HomeIcon } from '@heroicons/react/24/outline'
import { getHuishouden } from './api'
import { useApi } from './hooks/useApi'
import { useScrollPlek } from './hooks/useScrollPlek'
import { useThema } from './hooks/useThema'
import { isVerborgen, zetVerborgen } from './utils/geld'
import { ThemaContext } from './ui/themaContext'
import { AppContext } from './ui/appContext'
import RondgangSheet from './modules/huis/RondgangSheet'
import ToevoegenSheet, { ApparaatKiezenSheet } from './modules/huis/ToevoegenSheet'
import TaakSheet from './modules/huis/TaakSheet'
import Vangnet from './ui/Vangnet'
import { startKlaarAlsLeeg } from './utils/start'
import { leesStoring, probeerOpnieuw, volgStoring, zetStoring } from './utils/verbinding'

import './AppShell.css'

// Drie plekken: Mijn huis (je apparaten en wat er moet), Mijn financiën (inkomen, vermogen,
// vaste lasten en de aangifte) en Lijstjes (je eigen to-do's). Toevoegen doe je op de pagina zelf.
const MENU = [
  { naar: '/', label: 'Mijn huis', icoon: HomeIcon, hoort: (pad) => pad === '/' || pad === '/archief' || pad.startsWith('/apparaten') },
  { naar: '/financien', label: 'Mijn financiën', icoon: CurrencyEuroIcon, hoort: (pad) => pad.startsWith('/financien') },
  { naar: '/lijstjes', label: 'Lijstjes', icoon: CheckCircleIcon, hoort: (pad) => pad.startsWith('/lijstjes') },
]

// Heeft iemand "minder beweging" aan staan?
const rustig = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Het frame om elke pagina:
// - desktop (≥ 768px): een rustige balk bovenaan, met de instellingen rechts
// - mobiel: een zwevende balk onderin met de drie plekken; instellingen achter het tandwiel bovenin
// <Outlet /> is de plek waar React Router de huidige pagina invult.
function AppShell() {
  const themaState = useThema()
  const [versie, setVersie] = useState(0)
  const [verborgen, setVerborgen] = useState(isVerborgen)
  const { pathname } = useLocation()
  useScrollPlek()
  const storing = useSyncExternalStore(volgStoring, leesStoring)
  // Welke toevoeg-sheet open is: null | 'kies' | 'rondgang' | 'taak' (apparaat kiezen) | { taakVoor: apparaat }
  const [toevoegen, setToevoegen] = useState(null)
  const { data: huishouden } = useApi(getHuishouden, versie, { bewaar: 'huishouden' })
  const app = useMemo(
    () => ({
      versie,
      huishouden,
      ververs: () => setVersie((v) => v + 1),
      openToevoegen: () => setToevoegen('kies'),
      openTaakVoor: (apparaat) => setToevoegen({ taakVoor: apparaat }),
      verborgen,
      wisselVerborgen: () => {
        zetVerborgen(!verborgen)
        setVerborgen(!verborgen)
      },
    }),
    [versie, verborgen, huishouden],
  )

  // Startscherm weg als de eerste pagina niets hoeft te laden. Laadt hij wel iets, dan wacht
  // het startscherm daarop (useApi meldt zich aan; effecten van de pagina draaien vóór deze).
  useEffect(() => {
    startKlaarAlsLeeg()
  }, [])

  // Weer internet: vanzelf verversen. De balk gaat weg zodra er iets binnenkomt (useApi).
  const { ververs } = app
  useEffect(() => {
    const terug = () => leesStoring() && ververs()
    window.addEventListener('online', terug)
    return () => window.removeEventListener('online', terug)
  }, [ververs])
  // De melding hoort bij de pagina waar het misging; de volgende probeert het zelf weer
  useEffect(() => () => zetStoring(null), [pathname])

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
                {MENU.map(({ naar, label, icoon: Icoon, hoort }) => (
                  <Link key={naar} to={naar} className="balk__item" aria-current={hoort(pathname) ? 'page' : undefined}>
                    <Icoon aria-hidden />
                    {label}
                  </Link>
                ))}
                <Link to="/instellingen" state={{ van: pathname }} replace={pathname === '/instellingen'} className="balk__item" aria-current={pathname.startsWith('/instellingen') ? 'page' : undefined} aria-label="Instellingen" title="Instellingen">
                  <Cog6ToothIcon aria-hidden />
                </Link>
              </nav>
            </div>
          </header>

          <main className="shell__inhoud">
            {storing && (
              <div className="storing" role="status">
                <span>{storing} Wat je ziet kan verouderd zijn.</span>
                <button type="button" className="btn" onClick={() => probeerOpnieuw(storing, ververs)}>Opnieuw</button>
              </div>
            )}
            <Vangnet key={pathname}>
              <Outlet />
            </Vangnet>
          </main>

          <nav className="tabbalk" aria-label="Hoofdmenu">
            {MENU.map(({ naar, label, icoon: Icoon, hoort }) => (
              <Link key={naar} to={naar} replace={pathname === naar} onClick={() => pathname === naar && window.scrollTo({ top: 0, behavior: rustig() ? 'auto' : 'smooth' })} className="tabbalk__item" aria-current={hoort(pathname) ? 'page' : undefined}>
                <Icoon aria-hidden />
                {label}
              </Link>
            ))}
          </nav>

          {toevoegen === 'kies' && <ToevoegenSheet onKies={setToevoegen} onSluit={() => setToevoegen(null)} />}
          {toevoegen === 'rondgang' && <RondgangSheet onSluit={sluitToevoegen} />}
          {toevoegen === 'taak' && (
            <ApparaatKiezenSheet onKies={(apparaat) => setToevoegen({ taakVoor: apparaat })} onSluit={() => setToevoegen(null)} />
          )}
          {toevoegen?.taakVoor && <TaakSheet apparaat={toevoegen.taakVoor} onSluit={sluitToevoegen} />}
        </div>
      </AppContext.Provider>
    </ThemaContext.Provider>
  )
}

export default AppShell
