import { useState } from 'react'
import { ChevronRightIcon, MagnifyingGlassIcon } from '@heroicons/react/20/solid'
import { BanknotesIcon, BriefcaseIcon, BuildingLibraryIcon, ClipboardDocumentCheckIcon, HomeModernIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline'
import { getAssets, getLabels } from '../api'
import { useApi } from '../hooks/useApi'
import { ruimteTekst, ruimtesVan } from '../utils/ruimtes'
import { iconenPerCategorie } from './categorieIconen'
import Sheet from './Sheet'
import ApparaatTegel from './ApparaatTegel'
import { LijstLaden } from './LijstStatus'
import './Formulier.css'
import './Lijst.css'
import './ToevoegenSheet.css'

// De "+": eerst kiezen wat je wilt toevoegen. Zo kan een taak ook vanaf elk scherm,
// zonder eerst naar het apparaat te navigeren.
// onKies('rondgang' | 'taak' | 'contract' | 'loondienst' | 'rekening' | 'belasting')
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
        <button type="button" className="toevoegen__optie" onClick={() => onKies('contract')}>
          <BanknotesIcon aria-hidden />
          <span className="toevoegen__tekst">
            <strong>Contract of abonnement</strong>
            <span>Energie, verzekering, streaming: wat je vast betaalt</span>
          </span>
          <ChevronRightIcon className="toevoegen__pijl" aria-hidden />
        </button>
        <button type="button" className="toevoegen__optie" onClick={() => onKies('loondienst')}>
          <BriefcaseIcon aria-hidden />
          <span className="toevoegen__tekst">
            <strong>Loondienst</strong>
            <span>Je arbeidscontract: loon, vakantiegeld en pensioen</span>
          </span>
          <ChevronRightIcon className="toevoegen__pijl" aria-hidden />
        </button>
        <button type="button" className="toevoegen__optie" onClick={() => onKies('rekening')}>
          <BuildingLibraryIcon aria-hidden />
          <span className="toevoegen__tekst">
            <strong>Rekening, belegging of schuld</strong>
            <span>Voor je vermogen en box 3</span>
          </span>
          <ChevronRightIcon className="toevoegen__pijl" aria-hidden />
        </button>
        <button type="button" className="toevoegen__optie" onClick={() => onKies('belasting')}>
          <ReceiptPercentIcon aria-hidden />
          <span className="toevoegen__tekst">
            <strong>Voor de belasting</strong>
            <span>Jaaropgave, gift, zorgkosten: bewaren voor de aangifte</span>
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
