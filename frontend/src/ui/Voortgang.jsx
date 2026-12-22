import './Voortgang.css'

// Hoe ver ben je? Een balkje met de tekst eronder, bijvoorbeeld "3 van 8 binnen".
// Op de tegel Aangifte, bij Aangifte zelf en op de invullijst. klein: voor op een tegel.
function Voortgang({ klaar, totaal, wat, klein = false }) {
  const deel = totaal ? klaar / totaal : 0
  return (
    <span className={`voortgang ${klein ? 'voortgang--klein' : ''}`}>
      <span className="voortgang__balk" aria-hidden style={{ '--deel': deel }} />
      <span className="voortgang__tekst cijfers">{klaar} van {totaal} {wat}</span>
    </span>
  )
}

export default Voortgang
