import { useSearchParams } from 'react-router'
import Kop from '../ui/Kop'
import Overzicht from './Overzicht'
import Taken from './Taken'
import './Overzicht.css'

const VANDAAG = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })

// Het startscherm: alles wat er moet, op één plek.
// - Binnenkort: wat binnen een maand moet, gegroepeerd op urgentie (Overzicht.jsx)
// - Alles: ook wat verder weg ligt (Taken.jsx)
// De keuze staat in de URL (?weergave=alles), zodat "terug" en verversen gewoon werken.
function TakenScherm() {
  const [params, setParams] = useSearchParams()
  const alles = params.get('weergave') === 'alles'

  const kop = (
    <>
      <Kop titel="Taken" onder={<span className="eerste-hoofdletter">{VANDAAG.format(new Date())}</span>} />
      <div className="segment weergave" role="radiogroup" aria-label="Weergave">
        <button type="button" role="radio" aria-checked={!alles} className="segment__optie" onClick={() => setParams({}, { replace: true })}>
          Binnenkort
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={alles}
          className="segment__optie"
          onClick={() => setParams({ weergave: 'alles' }, { replace: true })}
        >
          Alles
        </button>
      </div>
    </>
  )

  return alles ? <Taken kop={kop} /> : <Overzicht kop={kop} />
}

export default TakenScherm
