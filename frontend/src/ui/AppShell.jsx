import { useEffect, useMemo, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { Cog6ToothIcon, CurrencyEuroIcon, HomeIcon } from '@heroicons/react/24/outline'
import { useScrollPlek } from '../hooks/useScrollPlek'
import { useThema } from '../hooks/useThema'
import { isVerborgen, zetVerborgen } from '../utils/geld'
import { ThemaContext } from './themaContext'
import { AppContext } from './appContext'
import RondgangSheet from './RondgangSheet'
import ToevoegenSheet, { ApparaatKiezenSheet } from './ToevoegenSheet'
import TaakSheet from './TaakSheet'
import { startKlaarAlsLeeg } from '../utils/start'

import './AppShell.css'

// Twee werelden: Mijn huis (je apparaten en wat er moet) en Mijn financiën (inkomen, vermogen,
// vaste lasten en de aangifte). Toevoegen doe je op de pagina zelf.
const MENU = [
  { naar: '/', label: 'Mijn huis', icoon: HomeIcon, hoort: (pad) => pad === '/' || pad === '/archief' || pad.startsWith('/apparaten') },
  { naar: '/financien', label: 'Mijn financiën', icoon: CurrencyEuroIcon, hoort: (pad) => pad.startsWith('/financien') },
]

// Het frame om elke pagina:
// - desktop (≥ 768px): een rustige balk bovenaan, met de instellingen rechts
// - mobiel: een zwevende balk onderin met de twee werelden; instellingen achter het tandwiel bovenin
// <Outlet /> is de plek waar React Router de huidige pagina invult.
function AppShell() {
  const themaState = useThema()
  const [versie, setVersie] = useState(0)
  const [verborgen, setVerborgen] = useState(isVerborgen)
  const { pathname } = useLocation()
  useScrollPlek()
  // Welke toevoeg-sheet open is: null | 'kies' | 'rondgang' | 'taak' (apparaat kiezen) | { taakVoor: apparaat }
  const [toevoegen, setToevoegen] = useState(null)
  const app = useMemo(
    () => ({
      versie,
      ververs: () => setVersie((v) => v + 1),
      openToevoegen: () => setToevoegen('kies'),
      openTaakVoor: (apparaat) => setToevoegen({ taakVoor: apparaat }),
      verborgen,
      wisselVerborgen: () => {
        zetVerborgen(!verborgen)
        setVerborgen(!verborgen)
      },
    }),
    [versie, verborgen],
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
                {MENU.map(({ naar, label, icoon: Icoon, hoort }) => (
                  <Link key={naar} to={naar} className="balk__item" aria-current={hoort(pathname) ? 'page' : undefined}>
                    <Icoon aria-hidden />
                    {label}
                  </Link>
                ))}
                <Link to="/instellingen" state={{ van: pathname }} replace={pathname === '/instellingen'} className="balk__item" aria-current={pathname === '/instellingen' ? 'page' : undefined} aria-label="Instellingen" title="Instellingen">
                  <Cog6ToothIcon aria-hidden />
                </Link>
              </nav>
            </div>
          </header>

          <main className="shell__inhoud">
            <Outlet />
          </main>

          <nav className="tabbalk" aria-label="Hoofdmenu">
            {MENU.map(({ naar, label, icoon: Icoon, hoort }) => (
              <Link key={naar} to={naar} replace={pathname === naar} onClick={() => pathname === naar && window.scrollTo({ top: 0, behavior: 'smooth' })} className="tabbalk__item" aria-current={hoort(pathname) ? 'page' : undefined}>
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
