import { DocumentDuplicateIcon } from '@heroicons/react/20/solid'
import { euro, naarInvoer } from '../utils/geld'
import './Kopieer.css'

// Een bedrag om over te nemen in de aangifte: tik erop en het getal (zonder € en punten) staat
// op het klembord. Leeg: een streepje. aftrek: tonen met een min (een schuld), maar het getal
// zonder min kopiëren, zoals de aangifte het vraagt.
function Kopieer({ centen, wat, toon, aftrek = false }) {
  if (centen == null) return <span className="kopieer zwak-tekst" aria-label="Nog niet ingevuld">–</span>
  async function kopieer() {
    try {
      await navigator.clipboard.writeText(naarInvoer(centen))
      toon({ tekst: `${wat} gekopieerd` })
    } catch {
      toon({ tekst: 'Kopiëren lukte niet' })
    }
  }
  const tekst = euro(aftrek ? -centen : centen)
  return (
    <button type="button" className="kopieer cijfers" onClick={kopieer} aria-label={`${tekst} kopiëren (${wat})`} title="Kopiëren">
      {tekst}
      <DocumentDuplicateIcon aria-hidden />
    </button>
  )
}

export default Kopieer
