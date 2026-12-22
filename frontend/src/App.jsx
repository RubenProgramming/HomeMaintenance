import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import AppShell from './ui/AppShell'
import Kop from './ui/Kop'
import MijnHuis from './pages/MijnHuis'
import ApparaatDetail from './pages/ApparaatDetail'
import Instellingen from './pages/Instellingen'
// Mijn financiën gebruik je niet elke dag: pas laden als je het opent
const deel = (laad, naam) => lazy(() => laad().then((m) => ({ default: m[naam] })))
const Financien = lazy(() => import('./pages/Financien'))
const Box2 = deel(() => import('./pages/Financien'), 'Box2')
const Inkomen = lazy(() => import('./pages/Inkomen'))
const Werkgever = deel(() => import('./pages/Inkomen'), 'Werkgever')
const Zzp = deel(() => import('./pages/Inkomen'), 'Zzp')
const Vermogen = lazy(() => import('./pages/Vermogen'))
const VermogenGroep = deel(() => import('./pages/Vermogen'), 'VermogenGroep')
const Rekening = deel(() => import('./pages/Vermogen'), 'Rekening')
const VasteLasten = lazy(() => import('./pages/VasteLasten'))
const Contract = deel(() => import('./pages/VasteLasten'), 'Contract')
const Belasting = lazy(() => import('./pages/Belasting'))
const Bouwstenen = lazy(() => import('./pages/Bouwstenen'))
const Invullijst = lazy(() => import('./pages/Invullijst'))

// Oude adressen (bladwijzers en eerdere pushmeldingen): Vaste lasten en Belasting staan nu bij Mijn financiën
function Verhuisd({ naar }) {
  const { search } = useLocation()
  return <Navigate to={`${naar}${search}`} replace />
}

// De "routekaart" van de app: welke URL toont welke pagina.
// Alle routes staan binnen <AppShell>, dus de navigatie is overal zichtbaar.
// :id is een variabel stuk van de URL, uit te lezen met useParams().
// Toevoegen (de "+") is geen pagina maar een sheet; die opent AppShell zelf.
function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<MijnHuis />} />
        <Route path="/archief" element={<MijnHuis key="archief" archief />} />
        {/* key: een andere key = nieuw component, zodat het formulier ook opent als je al op / was */}
        <Route path="/apparaten/nieuw" element={<MijnHuis key="nieuw" nieuw />} />
        <Route path="/apparaten/:id" element={<ApparaatDetail />} />
        {/* Oude adressen: alles staat nu op Mijn huis */}
        <Route path="/apparaten" element={<Navigate to="/" replace />} />
        <Route path="/taken" element={<Navigate to="/" replace />} />
        {[
          ['/financien', <Financien key="financien" />],
          ['/financien/inkomen', <Inkomen key="inkomen" />],
          ['/financien/inkomen/zzp/:id', <Zzp key="zzp" />],
          ['/financien/inkomen/:id', <Werkgever key="werkgever" />],
          ['/financien/vermogen', <Vermogen key="vermogen" />],
          ['/financien/vermogen/:groep', <VermogenGroep key="groep" />],
          ['/financien/rekening/:id', <Rekening key="rekening" />],
          ['/financien/lasten', <VasteLasten key="lasten" />],
          ['/financien/lasten/:id', <Contract key="contract" />],
          ['/financien/aangifte', <Belasting key="aangifte" />],
          ['/financien/aangifte/invullen', <Invullijst key="invullen" />],
          ['/financien/box2', <Box2 key="box2" />],
        ].map(([pad, pagina]) => (
          <Route key={pad} path={pad} element={<Suspense fallback={null}>{pagina}</Suspense>} />
        ))}
        <Route path="/lasten" element={<Verhuisd naar="/financien/lasten" />} />
        <Route path="/belasting" element={<Verhuisd naar="/financien/aangifte" />} />
        <Route path="/instellingen" element={<Instellingen />} />
        {/* Alle bouwstenen naast elkaar, om te vergelijken bij het ontwerpen. Staat in geen enkel menu. */}
        <Route path="/bouwstenen" element={<Suspense fallback={null}><Bouwstenen /></Suspense>} />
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
