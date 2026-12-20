import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'
import AppShell from './ui/AppShell'
import Kop from './ui/Kop'
import MijnHuis from './pages/MijnHuis'
import ApparaatDetail from './pages/ApparaatDetail'
import Instellingen from './pages/Instellingen'
import VasteLasten from './pages/VasteLasten'
// Belasting gebruik je een paar keer per jaar: pas laden als je de tab opent
const Belasting = lazy(() => import('./pages/Belasting'))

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
        <Route path="/lasten" element={<VasteLasten />} />
        <Route
          path="/belasting"
          element={
            <Suspense fallback={null}>
              <Belasting />
            </Suspense>
          }
        />
        <Route path="/instellingen" element={<Instellingen />} />
        <Route
          path="*"
          element={
            <>
              <Kop titel="Pagina niet gevonden" />
              <Link to="/">Naar Mijn huis</Link>
            </>
          }
        />
      </Route>
    </Routes>
  )
}

export default App
