import './Kop.css'

// Paginakop: grote serif-titel, optioneel een regel erboven (boven: bijv. de datum) en eronder,
// iets ervoor (voor: bijv. de apparaattegel) en knoppen rechts.
function Kop({ titel, boven, onder, voor, children }) {
  return (
    <header className="kop">
      {voor}
      <div className="kop__tekst">
        {boven && <div className="kop__boven">{boven}</div>}
        <h1 className="kop__titel">{titel}</h1>
        {onder && <div className="kop__onder">{onder}</div>}
      </div>
      {children && <div className="kop__acties">{children}</div>}
    </header>
  )
}

export default Kop
