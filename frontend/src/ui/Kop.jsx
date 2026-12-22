import { useEffect } from 'react'
import TandwielLink from './TandwielLink'
import TerugLink from './TerugLink'
import './Kop.css'

// De bovenkant van elke pagina, altijd met dezelfde opbouw:
// - balk: links terug (of op een beginpagina de datum), rechts het oogje en het tandwiel
// - titelregel: de titel, en rechts wat je op deze pagina kunt toevoegen of doen (children)
// Props: titel, onder: regel onder de titel, voor: iets ervoor (bijv. de apparaattegel),
// terug: [adres, naam]; zonder terug is het een beginpagina, met boven: bijv. de datum en het tandwiel,
// knoppen: extra knoppen in de balk (het oogje)
function Kop({ titel, boven, onder, voor, terug, knoppen, children }) {
  // Tabblad en geschiedenis van de browser: zo zie je ook daar op welke pagina je bent
  useEffect(() => {
    const naam = titel.trim()
    document.title = naam && naam !== 'Mijn huis' ? `${naam} · Mijn huis` : 'Mijn huis'
  }, [titel])

  return (
    <header className="kop">
      <div className="kop__balk">
        {terug ? <TerugLink naar={terug[0]}>{terug[1]}</TerugLink> : <span className="kop__boven">{boven}</span>}
        <span className="kop__knoppen">
          {knoppen}
          {!terug && <TandwielLink />}
        </span>
      </div>
      <div className="kop__regel">
        {voor}
        <div className="kop__tekst">
          <h1 className="kop__titel">{titel}</h1>
          {onder && <div className="kop__onder">{onder}</div>}
        </div>
        {children && <div className="kop__acties">{children}</div>}
      </div>
    </header>
  )
}

export default Kop
