import { getUitvoerders } from './api'
import { useApi } from '../../hooks/useApi'

const STANDAARD = ['Zelf', 'Monteur']

// "Door wie": een gewoon tekstveld met een uitklaplijst van wie het eerder deed
// (vaakst gebruikt eerst, zie GET /logs/uitvoerders), plus Zelf en Monteur.
function DoorWieVeld({ waarde, onChange }) {
  const { data } = useApi(getUitvoerders, null, { bewaar: 'uitvoerders' })
  const namen = [...(data ?? [])]
  for (const s of STANDAARD) if (!namen.some((n) => n.toLowerCase() === s.toLowerCase())) namen.push(s)

  return (
    <label className="veld">
      <span className="veld__label">Door wie</span>
      <input className="invoer" list="uitvoerders" value={waarde} onChange={(e) => onChange(e.target.value)} placeholder="Zelf, monteur, …" maxLength={80} />
      <datalist id="uitvoerders">
        {namen.map((n) => <option key={n} value={n} />)}
      </datalist>
    </label>
  )
}

export default DoorWieVeld
