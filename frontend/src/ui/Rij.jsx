import { Link } from 'react-router'
import { ChevronRightIcon } from '@heroicons/react/20/solid'
import './Lijst.css'

// Eén rij in een lijst, overal met dezelfde plekken:
// - links de naam, eronder een bijschrift (meta) en eventueel labels (<Label>)
// - rechts het bedrag, met eronder wat het is (klein)
// - helemaal rechts een pijl als je doorklikt, of iets anders (achter), zoals een knop of vinkje
// naar: adres van de pagina, of onOpen: functie. Zonder allebei is de rij alleen om te lezen.
// uit: doorgestreept (telt niet mee). index: voor de inloop-animatie.
function Rij({ titel, naar, onOpen, meta, labels, bedrag, klein, achter, uit = false, index = 0 }) {
  return (
    <div className="rij-wrap" style={{ '--i': Math.min(index, 12) }}>
      <div className="rij-clip">
        <div className={`rij rij--vast ${uit ? 'rij--uit' : ''} ${naar || onOpen ? '' : 'rij--lees'}`}>
          <span className="rij__hoofd">
            {naar ? (
              <Link to={naar} className="rij__titel rij__link">{titel}</Link>
            ) : onOpen ? (
              <button type="button" className="rij__titel rij__knop rij__link" onClick={onOpen}>{titel}</button>
            ) : (
              <span className="rij__titel">{titel}</span>
            )}
            {(meta || labels) && (
              <span className="rij__meta cijfers">
                {meta && <span>{meta}</span>}
                {labels}
              </span>
            )}
          </span>
          {bedrag != null && bedrag !== '' && (
            <span className="rij__bedrag cijfers">
              {bedrag}
              {klein && <small>{klein}</small>}
            </span>
          )}
          {achter ?? (naar && <ChevronRightIcon aria-hidden className="rij__pijl" />)}
        </div>
      </div>
    </div>
  )
}

// Kop boven een groep rijen: naam, eventueel het aantal en uitleg, en rechts het totaal.
// Het totaal staat bij wat het optelt.
export function GroepKop({ titel, icoon: Icoon, aantal, info, children }) {
  return (
    <div className="groep__kop">
      {Icoon && <Icoon aria-hidden className="groep__icoon" />}
      <span className="groep__naam">{titel}</span>
      {aantal != null && <span className="groep__aantal">{aantal}</span>}
      {info}
      {children && <span className="groep__rechts cijfers">{children}</span>}
    </div>
  )
}

// Klein gekleurd label. toon: 'rood' (te laat), 'amber' (binnenkort), 'info' (er ontbreekt iets),
// of niets (alleen ter info).
export function Label({ toon, children }) {
  return <span className={`tag ${toon && toon !== 'stil' ? `tag--${toon}` : ''}`}>{children}</span>
}

export default Rij
