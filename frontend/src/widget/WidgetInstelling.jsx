import { useState } from 'react'
import { DocumentDuplicateIcon } from '@heroicons/react/20/solid'
import { getWidget, maakWidget, trekWidgetIn } from '../api'
import { useApi } from '../hooks/useApi'
import Sheet from '../ui/Sheet'
import { formatDatum } from '../utils/datum'
import { widgetScript } from './script'
import './WidgetInstelling.css'

const SCRIPTABLE = 'https://apps.apple.com/nl/app/scriptable/id1405459188'

// Blok in Instellingen: je algemene lijst en het onderhoud als widget op een iPhone, via de gratis app Scriptable.
// Een webapp kan zelf geen widget maken. De code in het script zie je maar één keer; kwijt is dus een nieuwe maken.
function WidgetInstelling({ toon }) {
  const { data, fout, herlaad } = useApi(getWidget, null, { bewaar: 'widget' })
  const [bezig, setBezig] = useState(false)
  const [script, setScript] = useState(null)

  async function doe(actie) {
    setBezig(true)
    try {
      await actie()
      herlaad()
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    } finally {
      setBezig(false)
    }
  }

  const maak = () => doe(async () => {
    const { code, address } = await maakWidget()
    setScript(widgetScript({ server: new URL(address).origin, code, app: window.location.origin }))
  })
  const trekIn = () => doe(async () => {
    await trekWidgetIn()
    toon({ tekst: 'De widget krijgt geen gegevens meer' })
  })

  if (!data) {
    return fout ? <p className="formfout" role="alert">{fout}</p> : <div className="widget" aria-busy="true"><div className="skelet" style={{ width: '60%', height: 14 }} /></div>
  }

  return (
    <div className="widget">
      {data.createdAt && (
        <p>Gekoppeld op {formatDatum(data.createdAt)}. Maak je een nieuw script, dan werkt het vorige niet meer.</p>
      )}
      {data.createdAt && !data.rights.includes('lijstjes') && (
        <p>Je widget toont nu alleen onderhoud. Maak een nieuw script om ook je algemene lijst te zien en taken toe te voegen.</p>
      )}
      <div className="widget__knoppen">
        <button type="button" className="btn" disabled={bezig} onClick={maak}>
          {data.createdAt ? 'Nieuw script maken' : 'Widget maken'}
        </button>
        {data.createdAt && (
          <button type="button" className="btn btn--weg" disabled={bezig} onClick={trekIn}>Intrekken</button>
        )}
      </div>
      {script && <ScriptSheet script={script} toon={toon} onSluit={() => setScript(null)} />}
    </div>
  )
}

function ScriptSheet({ script, toon, onSluit }) {
  async function kopieer() {
    try {
      await navigator.clipboard.writeText(script)
      toon({ tekst: 'Script gekopieerd' })
    } catch {
      toon({ tekst: 'Kopiëren lukte niet. Probeer het nog eens.', fout: true })
    }
  }
  return (
    <Sheet
      titel="Widget op je iPhone"
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Klaar</button>
          <button type="button" className="btn btn--primair" onClick={kopieer}>
            <DocumentDuplicateIcon aria-hidden />
            Script kopiëren
          </button>
        </>
      )}
    >
      <ol className="widget__stappen">
        <li>Installeer de gratis app <a href={SCRIPTABLE} target="_blank" rel="noreferrer">Scriptable</a>.</li>
        <li>Kopieer hieronder het script.</li>
        <li>Open Scriptable, tik op <strong>+</strong> en plak het script. Tik bovenaan op de naam en noem het <strong>Mijn huis</strong>. Had je het al, vervang dan alles in dat script.</li>
        <li>Tik op afspelen. Je ziet dan een voorbeeld met je eigen taken.</li>
        <li>Houd je beginscherm ingedrukt, voeg een widget van Scriptable toe (groot toont het meest), tik erop en kies bij Script <strong>Mijn huis</strong>.</li>
      </ol>
      <p className="widget__let-op">
        In het script staat een code. Wie die heeft, kan je onderhoudstaken en je algemene lijst lezen en er taken bij
        zetten, en verder niets. Deel het dus niet. Je ziet de code alleen nu.
      </p>
    </Sheet>
  )
}

export default WidgetInstelling
