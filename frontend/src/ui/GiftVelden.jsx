import { AKTE } from '../utils/belasting'
import './Belasting.css'

// Wat de aangifte bij een gift vraagt: ANBI, RSIN en bij een periodieke gift de akte.
// Gedeeld door het formulier van een post (Belasting) en van een contract (Vaste lasten):
// bij een maandelijkse gift vul je het één keer in bij het contract, dan staat het elk jaar goed.

// waarden: zie giftNaarForm; zet(veld, waarde)
function GiftVelden({ waarden, zet }) {
  return (
    <>
      <label className="vink">
        <input type="checkbox" checked={waarden.anbi} onChange={(e) => zet('anbi', e.target.checked)} />
        <span>
          Het goede doel is een ANBI
          <small>Alleen dan telt de gift mee. Je vindt het in het ANBI-register van de Belastingdienst.</small>
        </span>
      </label>
      <label className="veld">
        <span className="veld__label">RSIN of fiscaal nummer <small>optioneel</small></span>
        <input className="invoer cijfers" value={waarden.rsin} onChange={(e) => zet('rsin', e.target.value)} maxLength={20} />
      </label>
      <label className="vink">
        <input type="checkbox" checked={waarden.periodic} onChange={(e) => zet('periodic', e.target.checked)} />
        <span>
          Periodieke gift
          <small>Vastgelegd in een akte voor minstens vijf jaar; dan geldt geen drempel.</small>
        </span>
      </label>
      {waarden.periodic && (
        <div className="post-sheet__raster">
          <label className="veld">
            <span className="veld__label">Vastgelegd in</span>
            <select className="invoer" value={waarden.deed} onChange={(e) => zet('deed', e.target.value)}>
              {Object.entries(AKTE).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="veld">
            <span className="veld__label">Transactienummer</span>
            <input className="invoer cijfers" value={waarden.deedNumber} onChange={(e) => zet('deedNumber', e.target.value)} maxLength={40} />
          </label>
          <label className="veld">
            <span className="veld__label">Ingangsdatum</span>
            <input className="invoer" type="date" value={waarden.deedStart} onChange={(e) => zet('deedStart', e.target.value)} />
          </label>
          <label className="veld">
            <span className="veld__label">Looptijd (jaren)</span>
            <input className="invoer cijfers" type="number" min={1} max={99} value={waarden.deedYears} onChange={(e) => zet('deedYears', e.target.value)} />
          </label>
        </div>
      )}
    </>
  )
}

export default GiftVelden
