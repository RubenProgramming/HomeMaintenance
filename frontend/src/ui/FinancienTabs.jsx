import { NavLink } from 'react-router'
import './Financien.css'

const TABS = [
  { naar: '/financien', label: 'Inkomen' },
  { naar: '/financien/box2', label: 'Box 2' },
  { naar: '/financien/vermogen', label: 'Vermogen' },
  { naar: '/financien/aangifte', label: 'Aangifte' },
]

// De vier delen van Financiën: beheren (inkomen, box 2, vermogen) en per jaar de aangifte.
function FinancienTabs() {
  return (
    <nav className="financien-tabs" aria-label="Onderdelen van Financiën">
      {TABS.map(({ naar, label }) => (
        <NavLink key={naar} to={naar} end={naar === '/financien'} className="financien-tabs__tab">{label}</NavLink>
      ))}
    </nav>
  )
}

export default FinancienTabs
