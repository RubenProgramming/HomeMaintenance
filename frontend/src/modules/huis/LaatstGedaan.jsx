import { formatDatum, vandaagInput, vanInputDatum } from '../../utils/datum'

const KEUZES = [
  { soort: 'onbekend', label: 'Weet ik niet' },
  { soort: 'vandaag', label: 'Net gedaan' },
  { soort: 'datum', label: 'Datum' },
]

// "Wanneer heb je dit voor het laatst gedaan?" Makkelijker te beantwoorden dan
// "wanneer moet het de eerste keer", en de app rekent de volgende keer zelf uit (eersteKeer in utils/datum).
// waarde: { soort, datum }  ·  volgende: de uitkomst ("2027-01-13"), om te laten zien
function LaatstGedaan({ waarde, onChange, volgende }) {
  return (
    <div className="veld">
      <span className="veld__label">Laatst gedaan</span>
      <div className="segment" role="radiogroup" aria-label="Laatst gedaan">
        {KEUZES.map(({ soort, label }) => (
          <button
            key={soort}
            type="button"
            role="radio"
            aria-checked={waarde.soort === soort}
            className="segment__optie"
            onClick={() => onChange({ soort, datum: waarde.datum || vandaagInput() })}
          >
            {label}
          </button>
        ))}
      </div>
      {waarde.soort === 'datum' && (
        <input
          className="invoer"
          type="date"
          value={waarde.datum}
          max={vandaagInput()}
          onChange={(e) => onChange({ ...waarde, datum: e.target.value })}
          aria-label="Datum laatst gedaan"
        />
      )}
      {volgende && <span className="veld__hint">Volgende keer: {formatDatum(vanInputDatum(volgende))}</span>}
    </div>
  )
}

export default LaatstGedaan
