import { PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'

// Het vrije "specs"-object van een apparaat bewerken, als lijst met rijen.
// De vertaling object <-> rijen staat in utils/specs.js.
//
// Bewaart zelf geen state: de ouder geeft "rijen" mee en krijgt via onChange
// de nieuwe lijst terug (een "controlled component").
// Bij opslaan gaat de hele lijst naar de backend, dus weghalen en hernoemen werken ook.
function SpecsVelden({ rijen, onChange }) {
  function wijzigRij(index, veld, waarde) {
    onChange(rijen.map((rij, i) => (i === index ? { ...rij, [veld]: waarde } : rij)))
  }

  return (
    <div className="specs">
      {rijen.map((rij, index) => (
        <div className="specs__rij" key={index}>
          <input
            className="invoer"
            placeholder="Naam, bijv. filtertype"
            aria-label="Naam van de specificatie"
            value={rij.sleutel}
            onChange={(e) => wijzigRij(index, 'sleutel', e.target.value)}
          />
          <input
            className="invoer"
            placeholder="Waarde"
            aria-label="Waarde"
            value={rij.waarde}
            onChange={(e) => wijzigRij(index, 'waarde', e.target.value)}
          />
          <button
            type="button"
            className="btn btn--stil btn--icoon"
            onClick={() => onChange(rijen.filter((_, i) => i !== index))}
            aria-label="Specificatie verwijderen"
            title="Verwijderen"
          >
            <XMarkIcon aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn--stil specs__toevoegen" onClick={() => onChange([...rijen, { sleutel: '', waarde: '' }])}>
        <PlusIcon aria-hidden />
        Specificatie toevoegen
      </button>
    </div>
  )
}

export default SpecsVelden
