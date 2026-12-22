import { useId } from 'react'
import './ContractPaneel.css'

// De gegevens van een rekening, werkgever, onderneming of contract: alles wat je alleen naleest in één kaart.
// rijen: [[label, waarde]]; een lege waarde valt weg. Notities horen er gewoon bij, als laatste rij.
function Gegevens({ rijen, titel = 'Gegevens' }) {
  const id = useId()
  const gevuld = rijen.filter(([, waarde]) => waarde)
  if (gevuld.length === 0) return null
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="contract__kop">{titel}</h3>
      <dl className="contract__gegevens">
        {gevuld.map(([label, waarde]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{waarde}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default Gegevens
