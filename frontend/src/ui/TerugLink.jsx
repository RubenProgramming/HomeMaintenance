import { Link, useNavigate } from 'react-router'
import { ChevronLeftIcon } from '@heroicons/react/24/outline'
import { vorigePagina } from '../hooks/useScrollPlek'

// Terug naar de pagina erboven. Kom je daar net vandaan, dan is dit hetzelfde als de terugknop van
// je telefoon: je staat weer op de plek waar je was. Anders (bijv. via een melding) een gewone link.
function TerugLink({ naar, children }) {
  const navigate = useNavigate()
  function ga(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !vorigePagina(naar)) return
    e.preventDefault()
    navigate(-1)
  }
  return (
    <Link to={naar} className="terug" onClick={ga}>
      <ChevronLeftIcon aria-hidden />
      {children}
    </Link>
  )
}

export default TerugLink
