import { probeerOpnieuw } from '../utils/verbinding'
import './Lijst.css'
import './HuisTegel.css'

// Wat een lijst toont terwijl hij laadt, als het misgaat, of als er nog niets in staat.

// Grijze balkjes in de vorm van rijen (een "skelet"), zodat de pagina niet verspringt.
// bedrag: er staat een groot bedrag boven de lijst, en rechts in elke rij een kleiner (Mijn financiën)
export function LijstLaden({ rijen = 4, bedrag = false }) {
  const breedtes = [46, 34, 42, 30, 44, 36]
  return (
    <div aria-busy="true" aria-label="Laden">
      {bedrag && (
        <div className="laden__bedrag">
          <div className="skelet" style={{ width: 150, height: 32 }} />
          <div className="skelet" style={{ width: 210, height: 14 }} />
        </div>
      )}
      <div className="lijst">
        {Array.from({ length: rijen }, (_, i) => (
          <div key={i} className="rij rij--laden">
            <div className="skelet" style={{ width: `${breedtes[i % breedtes.length]}%`, height: 14 }} />
            {bedrag && <div className="skelet" style={{ width: 64, height: 14 }} />}
          </div>
        ))}
      </div>
    </div>
  )
}

// Hetzelfde voor een pagina met tegels
export function TegelsLaden() {
  return (
    <div className="huistegels" aria-busy="true" aria-label="Laden">
      {[0, 1, 2, 3].map((i) => <div key={i} className="skelet skelet--tegel" />)}
    </div>
  )
}

// Er staat nog niets: wat hier hoort te staan (children) en een knop om verder te gaan (knop)
export function LijstLeeg({ titel, children, knop, ...rest }) {
  return (
    <div className="lijst lijst-leeg" {...rest}>
      <strong>{titel}</strong>
      {children && <p>{children}</p>}
      {knop && <div className="lijst-leeg__knop">{knop}</div>}
    </div>
  )
}

// melding: een hele zin (utils/verbinding.js)
export function LijstFout({ melding, opnieuw }) {
  return (
    <LijstLeeg
      role="alert"
      titel="Dit kan nu niet geladen worden"
      knop={opnieuw && <button type="button" className="btn" onClick={() => probeerOpnieuw(melding, opnieuw)}>Opnieuw proberen</button>}
    >
      {melding}
    </LijstLeeg>
  )
}
