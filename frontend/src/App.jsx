import { Suspense } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import AppShell from './AppShell'
import { MODULES } from './modules'
import { lui } from './modules/lui'
import Instellingen from './pages/Instellingen'
import Kop from './ui/Kop'

const ROUTES = [
  ...MODULES.flatMap((m) => m.routes),
  // Pagina's die niet bij één module horen
  { pad: '/instellingen', Pagina: Instellingen },
  { pad: '/uitnodiging/:code', Pagina: lui(() => import('./pages/Uitnodiging')) },
  { pad: '/financien', Pagina: lui(() => import('./pages/Financien')) },
  { pad: '/financien/box2', Pagina: lui(() => import('./pages/Financien'), 'Box2') },
  // Alle bouwstenen naast elkaar, om te vergelijken bij het ontwerpen. Staat in geen enkel menu.
  { pad: '/bouwstenen', Pagina: lui(() => import('./pages/Bouwstenen')) },
]
const VERHUISD = MODULES.flatMap((m) => Object.entries(m.verhuisd ?? {}))

// Een oud adres: door naar het nieuwe, met alles wat achter het vraagteken staat
function Verhuisd({ naar }) {
  const { search } = useLocation()
  return <Navigate to={`${naar}${search}`} replace />
}

// De "routekaart" van de app: welke URL toont welke pagina. De modules geven hun eigen pagina's op.
// Alle routes staan binnen <AppShell>, dus de navigatie is overal zichtbaar.
// :id is een variabel stuk van de URL, uit te lezen met useParams().
// Toevoegen (de "+") is geen pagina maar een sheet; die opent AppShell zelf.
function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {/* key: een andere key = nieuw component, zodat het formulier van /apparaten/nieuw ook opent als je al op / was */}
        {ROUTES.map(({ pad, Pagina, props }) => (
          <Route key={pad} path={pad} element={<Suspense fallback={null}><Pagina key={pad} {...props} /></Suspense>} />
        ))}
        {VERHUISD.map(([oud, naar]) => (
          <Route key={oud} path={oud} element={<Verhuisd naar={naar} />} />
        ))}
        <Route
          path="*"
          element={
            <>
              <Kop titel="Pagina niet gevonden" onder="Deze pagina bestaat niet of is verhuisd." />
              <Link to="/" className="btn btn--primair">Naar Mijn huis</Link>
            </>
          }
        />
      </Route>
    </Routes>
  )
}

export default App
