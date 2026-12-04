import { CATEGORIE_ICONEN, raadIcoon } from './categorieIconen'
import './ApparaatTegel.css'

// Klein vierkant vooraan een apparaat, met een eigen kleur per soort:
// 1. het icoon van zijn categorie (gekozen in Instellingen), anders
// 2. een geraden icoon op basis van de naam ("CV-ketel" → vlam), anders
// 3. de eerste letter, neutraal.
// Zo zie je meteen het verschil tussen een apparaat (tegel) en een taak (rondje),
// en herken je soorten apparaten aan kleur en icoon.
// - groot: voor in de paginakop van een apparaat
function ApparaatTegel({ icoon, categorie, naam, groot = false }) {
  const sleutel = CATEGORIE_ICONEN[icoon] ? icoon : raadIcoon(naam, categorie)
  const gevonden = CATEGORIE_ICONEN[sleutel]
  const letter = (categorie || naam || '?').trim()[0]?.toUpperCase()

  return (
    <span
      className={`tegel ${groot ? 'tegel--groot' : ''} ${gevonden ? 'tegel--kleur' : ''}`}
      style={gevonden ? { '--tegel-kleur': gevonden.kleur } : undefined}
      aria-hidden
    >
      {gevonden ? <gevonden.icoon /> : letter}
    </span>
  )
}

// Alleen het gekleurde icoon, klein, voor in een regel tekst (bijv. de apparaatnaam in een takenrij)
export function ApparaatIcoon({ icoon, categorie, naam }) {
  const sleutel = CATEGORIE_ICONEN[icoon] ? icoon : raadIcoon(naam, categorie)
  const gevonden = CATEGORIE_ICONEN[sleutel]
  if (!gevonden) return null
  return <gevonden.icoon className="apparaat-icoon" style={{ color: gevonden.kleur }} aria-hidden />
}

export default ApparaatTegel
