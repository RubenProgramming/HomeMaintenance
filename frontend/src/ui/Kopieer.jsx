import { DocumentDuplicateIcon } from '@heroicons/react/20/solid'
import { euro, naarInvoer } from '../utils/geld'
import './Kopieer.css'

// Een bedrag om over te nemen in de aangifte: tik erop en het getal (zonder € en punten) staat
// op het klembord. Leeg: een streepje. aftrek: tonen met een min (een schuld), maar het getal
// zonder min kopiëren, zoals de aangifte het vraagt.
// tekst: in plaats van een bedrag, bijvoorbeeld een RSIN.
function Kopieer({ centen, tekst: vast = null, wat, toon, aftrek = false }) {
  if (centen == null && !vast) return <span className="kopieer zwak-tekst" aria-label="Nog niet ingevuld">–</span>
  async function kopieer() {
    try {
      await navigator.clipboard.writeText(vast ?? naarInvoer(centen))
      toon({ tekst: `${wat} gekopieerd` })
    } catch {
      toon({ tekst: 'Kopiëren lukte niet' })
    }
  }
  const tekst = vast ?? euro(aftrek ? -centen : centen)
  return (
    <button type="button" className="kopieer tikruim cijfers" onClick={kopieer} aria-label={`${tekst} kopiëren (${wat})`} title="Kopiëren">
      {tekst}
      <DocumentDuplicateIcon aria-hidden />
    </button>
  )
}

export default Kopieer
