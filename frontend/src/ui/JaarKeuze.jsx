import './Financien.css'

// Jaar kiezen als dropdown, met een korte uitleg erachter.
// Props: label (voor schermlezers), jaren, jaar, onKies(jaar), uitleg
function JaarKeuze({ label = 'Jaar', jaren, jaar, onKies, uitleg }) {
  return (
    <div className="jaar-keuze">
      <select className="invoer" value={jaar} onChange={(e) => onKies(Number(e.target.value))} aria-label={label}>
        {jaren.map((j) => <option key={j} value={j}>{j}</option>)}
      </select>
      {uitleg && <span>{uitleg}</span>}
    </div>
  )
}

export default JaarKeuze
