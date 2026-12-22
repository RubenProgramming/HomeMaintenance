import { CheckIcon } from '@heroicons/react/20/solid'
import './Formulier.css'

// Een paar keuzes onder elkaar in één rustig blok: tik er een aan en het gebeurt.
// Voor keuzes die meteen iets doen. Vul je een veld in, gebruik dan een dropdown.
// - opties: [{ label, bij, icoon, gekozen, onKies }]; bij: klein en grijs rechts, bijv. de datum
function KeuzeLijst({ opties, uit = false, label }) {
  return (
    <ul className="keuzelijst" aria-label={label}>
      {opties.map(({ label: tekst, bij, icoon: Icoon, gekozen, onKies }) => (
        <li key={tekst}>
          <button type="button" className="keuzelijst__optie" onClick={onKies} disabled={uit} aria-pressed={gekozen}>
            {Icoon && <Icoon aria-hidden />}
            <span className="keuzelijst__label">{tekst}</span>
            {bij && <span className="keuzelijst__bij cijfers">{bij}</span>}
            {gekozen && <CheckIcon aria-hidden />}
          </button>
        </li>
      ))}
    </ul>
  )
}

export default KeuzeLijst
