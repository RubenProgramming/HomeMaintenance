import { Link, useLocation } from 'react-router'
import { Cog6ToothIcon } from '@heroicons/react/24/outline'

// Op de telefoon staan de instellingen achter dit tandwiel (op desktop in de balk bovenaan).
// van: zodat Instellingen terug kan naar waar je vandaan kwam.
function TandwielLink() {
  const { pathname } = useLocation()
  return (
    <Link to="/instellingen" state={{ van: pathname }} className="btn btn--stil btn--icoon alleen-mobiel" aria-label="Instellingen">
      <Cog6ToothIcon aria-hidden />
    </Link>
  )
}

export default TandwielLink
