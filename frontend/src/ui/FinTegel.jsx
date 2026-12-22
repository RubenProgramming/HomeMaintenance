import { Link } from 'react-router'
import './HuisTegel.css'
import './ApparaatTegel.css'
import './Financien.css'

// Een plek bij Mijn financiën als tegel, met het belangrijkste cijfer erop. Zelfde vorm als de
// apparaten op Mijn huis; zet ze in een <div className="huistegels">.
// children: iets anders dan een bedrag, zoals de voortgang bij Aangifte.
function FinTegel({ naar, icoon: Icoon, kleur, naam, cijfer, klein, children, index = 0 }) {
  return (
    <Link to={naar} className="huistegel fintegel" style={{ '--i': index }}>
      <span className="huistegel__boven">
        <span className="tegel tegel--kleur" style={{ '--tegel-kleur': kleur }}><Icoon aria-hidden /></span>
      </span>
      <span className="fintegel__naam">{naam}</span>
      {children || (
        <>
          <strong className="fintegel__cijfer serif cijfers">{cijfer}</strong>
          <span className="fintegel__klein">{klein}</span>
        </>
      )}
    </Link>
  )
}

// Het bedrag waar een pagina over gaat, groot bovenaan
export function GrootBedrag({ bedrag, children }) {
  return (
    <p className="groot-bedrag">
      <strong className="serif cijfers">{bedrag}</strong>
      <span className="cijfers">{children}</span>
    </p>
  )
}

export default FinTegel
