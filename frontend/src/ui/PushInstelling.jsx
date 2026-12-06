import { useState } from 'react'
import { BellAlertIcon, BellSlashIcon, DevicePhoneMobileIcon } from '@heroicons/react/20/solid'
import { getPushAbonnementen, testPush } from '../api'
import { useApi } from '../hooks/useApi'
import { usePush } from '../hooks/usePush'
import './PushInstelling.css'

const UITLEG = {
  'niet-ondersteund': 'Deze browser kan geen pushmeldingen ontvangen. Probeer Chrome of Edge, of zet de app op je beginscherm.',
  beginscherm:
    'Op een iPhone werken meldingen alleen vanuit de app op je beginscherm. Tik in Safari op Delen (vierkant met pijl) → "Zet op beginscherm", open de app daarvandaan en kom hier terug.',
  geweigerd:
    'Meldingen zijn voor deze app geblokkeerd. Zet ze weer aan in de instellingen van je browser of telefoon (bij de site of app "Mijn huis"), en kom dan terug.',
}

// Blok in Instellingen: pushmeldingen op dit apparaat aan/uit, testmelding, aangemelde apparaten.
// toon: melding onderin (de pagina heeft er één)
function PushInstelling({ toon }) {
  const { status, bezig, aanzetten, uitzetten } = usePush()
  const { data: apparaten, herlaad } = useApi(() => getPushAbonnementen(), null, { bewaar: 'push' })
  const [testBezig, setTestBezig] = useState(false)

  async function actie(functie, tekst) {
    try {
      await functie()
      herlaad()
      if (tekst) toon({ tekst })
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    }
  }

  async function test() {
    setTestBezig(true)
    try {
      const { verstuurd } = await testPush()
      toon({ tekst: verstuurd ? `Testmelding verstuurd naar ${verstuurd} apparaat${verstuurd === 1 ? '' : 'en'}` : 'Geen apparaten aangemeld' })
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    } finally {
      setTestBezig(false)
    }
  }

  return (
    <div className="push">
      {status === 'aan' && (
        <p className="push__status push__status--aan">
          <BellAlertIcon aria-hidden />
          Meldingen staan aan op dit apparaat
        </p>
      )}
      {UITLEG[status] && (
        <p className="push__status">
          <BellSlashIcon aria-hidden />
          {UITLEG[status]}
        </p>
      )}

      <div className="push__knoppen">
        {status === 'uit' && (
          <button type="button" className="btn btn--primair" disabled={bezig} onClick={() => actie(aanzetten, 'Meldingen staan aan')}>
            <BellAlertIcon aria-hidden />
            {bezig ? 'Bezig…' : 'Meldingen aanzetten'}
          </button>
        )}
        {status === 'aan' && (
          <>
            <button type="button" className="btn" disabled={testBezig} onClick={test}>
              {testBezig ? 'Versturen…' : 'Testmelding sturen'}
            </button>
            <button type="button" className="btn btn--stil" disabled={bezig} onClick={() => actie(uitzetten, 'Meldingen uitgezet op dit apparaat')}>
              Uitzetten op dit apparaat
            </button>
          </>
        )}
      </div>

      {apparaten?.length > 0 && (
        <div className="push__apparaten">
          <span className="veld__label">Aangemelde apparaten</span>
          <ul>
            {apparaten.map((a) => (
              <li key={a.endpoint}>
                <DevicePhoneMobileIcon aria-hidden />
                {a.apparaat || 'Apparaat'}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default PushInstelling
