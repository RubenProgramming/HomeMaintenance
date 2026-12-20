import { useState } from 'react'
import { ChevronRightIcon } from '@heroicons/react/20/solid'

// Optionele velden onder één uitklapper, zodat een formulier begint met alleen wat nodig is.
// - titel: standaard "Meer details"
// - samenvatting: wat erin zit, bijv. "merk, model, links" (klein, achter de titel)
// - open: begint open (bij bewerken als er al iets is ingevuld). Alleen bij het openen van het
//   formulier: daarna klapt hij niet vanzelf dicht als je een veld leeg maakt.
// Een gewone <details>: werkt met toetsenbord en schermlezer zonder extra code.
function MeerDetails({ titel = 'Meer details', samenvatting, open = false, children }) {
  const [isOpen, setOpen] = useState(open)
  return (
    <details className="meer-details" open={isOpen} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <ChevronRightIcon className="meer-details__pijl" aria-hidden />
        <span>{titel}</span>
        {samenvatting && <small>{samenvatting}</small>}
      </summary>
      <div className="velden meer-details__inhoud">{children}</div>
    </details>
  )
}

export default MeerDetails
