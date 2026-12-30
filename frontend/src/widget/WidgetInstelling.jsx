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
  const [knopUitleg, setKnopUitleg] = useState(false)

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
        {data.createdAt && data.rights.includes('lijstjes') && (
          <button type="button" className="btn" onClick={() => setKnopUitleg(true)}>Knop voor nieuwe taak</button>
        )}
        {data.createdAt && (
          <button type="button" className="btn btn--weg" disabled={bezig} onClick={trekIn}>Intrekken</button>
        )}
      </div>
      {script && <ScriptSheet script={script} toon={toon} onSluit={() => setScript(null)} />}
      {knopUitleg && <KnopSheet onSluit={() => setKnopUitleg(false)} />}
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
        <li>Tik op afspelen en kies <strong>Voorbeeld bekijken</strong>. Je ziet dan je eigen taken.</li>
        <li>Houd je beginscherm ingedrukt, voeg een widget van Scriptable toe (groot toont het meest), tik erop en kies bij Script <strong>Mijn huis</strong>.</li>
      </ol>
      <p className="widget__let-op">
        Liever wat doorzichtig? Speel het script nog eens af en kies <strong>Doorzichtige achtergrond</strong>.
      </p>
      <p className="widget__let-op">
        In het script staat een code. Wie die heeft, kan je onderhoudstaken en je algemene lijst lezen en er taken bij
        zetten, en verder niets. Deel het dus niet. Je ziet de code alleen nu.
      </p>
    </Sheet>
  )
}

// Een widget kan geen invoerveld tonen, de app Opdrachten van Apple wel: over je beginscherm, zonder een app te openen.
// Hoe dat veld eruitziet bepaalt iOS. Een opdracht is niet als bestand mee te geven, dus je maakt hem zelf.
function KnopSheet({ onSluit }) {
  return (
    <Sheet
      titel="Knop voor nieuwe taak"
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => <button type="button" className="btn btn--primair" onClick={sluit}>Klaar</button>}
    >
      <p className="widget__inleiding">
        Tik op de knop, typ je taak in het veldje over je beginscherm en hij staat op je algemene lijst. Je maakt hem één
        keer in de app Opdrachten van Apple. De widget moet al werken.
      </p>
      <ol className="widget__stappen">
        <li>
          Houd dit icoon ingedrukt en bewaar het in Foto&apos;s.
          <img className="widget__icoon" src="/icons/nieuwe-taak.png" alt="Icoon: huis met een plus" width="72" height="72" />
        </li>
        <li>Open Opdrachten, maak een nieuwe opdracht en noem hem <strong>Nieuwe taak</strong>.</li>
        <li>Voeg <strong>Vraag om invoer</strong> toe. Kies tekst, met als vraag <strong>Wat moet er gebeuren?</strong></li>
        <li>
          Zoek op <strong>Scriptable</strong> en voeg het blok toe dat een bewaard script uitvoert (<strong>Run saved
          script</strong>). Kies je widgetscript en klap het blok open met het pijltje.
        </li>
        <li>
          Kies bij Input Type <strong>Text</strong> en zet in het veld eronder het blokje <strong>Invoer opgegeven</strong>.
          Zet <strong>Toon bij uitvoeren</strong> en <strong>Open bij uitvoeren</strong> uit.
        </li>
        <li>Voeg <strong>Toon melding</strong> toe, met daarin <strong>Script Result</strong>. Zo zie je of het gelukt is.</li>
        <li>Tik onderaan op de i, kies <strong>Zet op beginscherm</strong>, tik op het icoon en kies de foto van stap 1.</li>
      </ol>
      <p className="widget__let-op">
        De eerste keer vraagt je iPhone om toestemming. Lukt het toevoegen niet, maak dan een nieuw script en vervang het
        oude in Scriptable. Met Siri werkt het ook: zeg de naam van de opdracht.
      </p>
    </Sheet>
  )
}

export default WidgetInstelling
