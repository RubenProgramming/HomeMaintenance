import { Component } from 'react'
import { LijstLeeg } from './LijstStatus'

// Gaat het tekenen van een pagina mis, dan zou React de hele app leeg maken. Dit vangt dat op.
// Meestal is er net een nieuwe versie live gezet en bestaat het stukje code van deze pagina niet meer
// (pagina's bij Mijn financiën laden pas als je ze opent); opnieuw laden lost dat op.
// Geef het een key per adres: naar een andere pagina gaan is dan genoeg om weer verder te kunnen.
class Vangnet extends Component {
  state = { mis: false }

  static getDerivedStateFromError() {
    return { mis: true }
  }

  render() {
    if (!this.state.mis) return this.props.children
    return (
      <LijstLeeg
        role="alert"
        titel="Deze pagina kan nu niet geopend worden"
        knop={<button type="button" className="btn btn--primair" onClick={() => window.location.reload()}>Opnieuw laden</button>}
      >
        Misschien is er net een nieuwe versie van de app, of je hebt even geen internet.
      </LijstLeeg>
    )
  }
}

export default Vangnet
