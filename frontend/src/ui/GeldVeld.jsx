import Info from './Info'

// Bedrag in euro's, overal hetzelfde: als tekst zoals je het typt ("42,50", "1.234", "15"),
// omrekenen naar centen doet naarCenten (utils/geld.js) bij het opslaan.
// - hint: uitleg achter een i-icoontje
// - extra: rest van de props gaat naar het invoerveld (bijv. required, name)
function GeldVeld({ label, waarde, onChange, hint = null, ...extra }) {
  return (
    <label className="veld">
      <span className="veld__label">
        {label} {hint && <Info>{hint}</Info>}
      </span>
      <span className="invoer-groep">
        <span className="invoer-groep__voor" aria-hidden>€</span>
        <input
          className="invoer cijfers"
          inputMode="decimal"
          value={waarde}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0,00"
          aria-label={label} // met uitleg erbij hoort het label anders bij het i-knopje
          {...extra}
        />
      </span>
    </label>
  )
}

export default GeldVeld
