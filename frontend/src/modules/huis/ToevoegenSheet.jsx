import { useState } from 'react'
import { ChevronRightIcon, MagnifyingGlassIcon } from '@heroicons/react/20/solid'
import { ClipboardDocumentCheckIcon, HomeModernIcon } from '@heroicons/react/24/outline'
import { getLabels } from '../../api'
import { getAssets } from './api'
import { useApi } from '../../hooks/useApi'
import { ruimteTekst, ruimtesVan } from './ruimtes'
import { iconenPerCategorie } from '../../ui/categorieIconen'
import Sheet from '../../ui/Sheet'
import ApparaatTegel from '../../ui/ApparaatTegel'
import { LijstLaden } from '../../ui/LijstStatus'
import '../../ui/Formulier.css'
import '../../ui/Lijst.css'
import './ToevoegenSheet.css'

// De "+" op Mijn huis: eerst kiezen wat je wilt toevoegen. Zo kan een taak ook zonder eerst
// naar het apparaat te navigeren.
// onKies('rondgang' | 'taak')
function ToevoegenSheet({ onKies, onSluit }) {
  return (
    <Sheet titel="Toevoegen" onSluit={onSluit} focusVeld={false}>
      <div className="toevoegen">
        <button type="button" className="toevoegen__optie" onClick={() => onKies('rondgang')}>
          <HomeModernIcon aria-hidden />
          <span className="toevoegen__tekst">
            <strong>Apparaten toevoegen</strong>
            <span>Kamer voor kamer, met het onderhoud erbij</span>
          </span>
          <ChevronRightIcon className="toevoegen__pijl" aria-hidden />
        </button>
        <button type="button" className="toevoegen__optie" onClick={() => onKies('taak')}>
          <ClipboardDocumentCheckIcon aria-hidden />
          <span className="toevoegen__tekst">
            <strong>Taak toevoegen</strong>
            <span>Onderhoud voor een apparaat dat er al is</span>
          </span>
          <ChevronRightIcon className="toevoegen__pijl" aria-hidden />
        </button>
      </div>
    </Sheet>
  )
}

// Stap 1 van "Taak toevoegen": voor welk apparaat? Zoeken, recentst toegevoegde bovenaan.
// onKies(apparaat) → daarna opent AppShell de TaakSheet voor dat apparaat
export function ApparaatKiezenSheet({ onKies, onSluit }) {
  const [zoek, setZoek] = useState('')
  const { data, traag } = useApi(
    () => Promise.all([getAssets(), getLabels('categories')]).then(([apparaten, categorieen]) => ({ apparaten, categorieen })),
    null,
    { bewaar: 'apparaat-kiezen' },
  )

  const tekst = zoek.trim().toLowerCase()
  // Een MongoDB-id begint met de aanmaaktijd, dus aflopend sorteren = nieuwste eerst
  const apparaten = [...(data?.apparaten ?? [])]
    .sort((a, b) => (a._id < b._id ? 1 : -1))
    .filter((a) => [a.name, ...ruimtesVan(a), a.brand].some((v) => v?.toLowerCase().includes(tekst)))
  const icoonVan = iconenPerCategorie(data?.categorieen)

  return (
    <Sheet titel="Taak toevoegen" onSluit={onSluit} vol focusVeld={false}>
      <div className="toevoegen">
        <p className="gedempt-tekst">Voor welk apparaat?</p>
        <label className="zoekveld-vol">
          <MagnifyingGlassIcon aria-hidden />
          <input
            type="search"
            className="invoer"
            placeholder="Zoeken"
            value={zoek}
            onChange={(e) => setZoek(e.target.value)}
            aria-label="Apparaat zoeken"
          />
        </label>
        {!data ? (
          traag && <LijstLaden rijen={4} />
        ) : apparaten.length === 0 ? (
          <p className="gedempt-tekst">Geen apparaat gevonden. Voeg het eerst toe via "Apparaten toevoegen".</p>
        ) : (
          <ul className="toevoegen__lijst">
            {apparaten.map((a) => (
              <li key={a._id}>
                <button type="button" className="rij toevoegen__apparaat" onClick={() => onKies(a)}>
                  <ApparaatTegel icoon={icoonVan[a.category?.toLowerCase()]} categorie={a.category} naam={a.name} />
                  <span className="rij__hoofd">
                    <span className="rij__titel">{a.name}</span>
                    <span className="rij__meta">{ruimteTekst(a, { kort: true })}</span>
                  </span>
                  <ChevronRightIcon className="toevoegen__pijl" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  )
}

export default ToevoegenSheet
