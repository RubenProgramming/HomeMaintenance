import { useState } from 'react'
import { ArrowDownTrayIcon, CheckCircleIcon } from '@heroicons/react/20/solid'
import { getBackup, getLaatsteBackup } from '../api'
import { useApi } from '../hooks/useApi'
import { backupNaam, grootte, isHeleZip } from '../utils/backup'
import { formatDatum, vandaagInput } from '../utils/datum'
import './BackupInstelling.css'

// Op een telefoon gaat bewaren via het deelmenu (Bewaar in Bestanden). Vanuit de app op je
// beginscherm werkt een gewone download daar niet goed.
const viaDelen = (bestand) =>
  window.matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [bestand] }))

function download(bestand) {
  const adres = URL.createObjectURL(bestand)
  const link = document.createElement('a')
  link.href = adres
  link.download = bestand.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(adres), 60_000)
}

// Blok in Instellingen: alles downloaden in één zip.
// Delen mag alleen direct na een tik, en het ophalen duurt langer. Daarom zijn het op een
// telefoon twee tikken: eerst maken, dan bewaren.
function BackupInstelling({ toon }) {
  const { data, herlaad } = useApi(() => getLaatsteBackup(), null, { bewaar: 'backup' })
  const [bezig, setBezig] = useState(false)
  const [klaar, setKlaar] = useState(null)

  async function maak() {
    setBezig(true)
    try {
      const blob = await getBackup()
      if (!(await isHeleZip(blob))) throw new Error('De back-up is onderweg afgebroken. Probeer het nog eens.')
      const bestand = new File([blob], backupNaam(vandaagInput()), { type: 'application/zip' })
      if (viaDelen(bestand)) setKlaar(bestand)
      else {
        download(bestand)
        toon({ tekst: `Back-up gedownload (${grootte(bestand.size)})` })
      }
      herlaad()
    } catch (err) {
      toon({ tekst: err.message, fout: true })
    } finally {
      setBezig(false)
    }
  }

  async function bewaar() {
    try {
      await navigator.share({ files: [klaar] })
      setKlaar(null)
    } catch (err) {
      // Deelmenu dichtgedaan: de back-up blijft klaarstaan
      if (err.name !== 'AbortError') toon({ tekst: 'Bewaren is niet gelukt. Probeer het nog eens.', fout: true })
    }
  }

  return (
    <div className="backup">
      {klaar ? (
        <>
          <p className="backup__status" role="status">
            <CheckCircleIcon aria-hidden />
            De back-up staat klaar ({grootte(klaar.size)}). Kies een plek om hem te bewaren.
          </p>
          <button type="button" className="btn btn--primair" onClick={bewaar}>Back-up bewaren</button>
        </>
      ) : (
        <>
          {data && (
            <p className="backup__status">
              {data.laatste ? `Laatste back-up: ${formatDatum(data.laatste)}` : 'Je hebt nog geen back-up gemaakt.'}
            </p>
          )}
          <button type="button" className="btn" disabled={bezig} onClick={maak}>
            <ArrowDownTrayIcon aria-hidden />
            {bezig ? 'Back-up maken…' : 'Back-up maken'}
          </button>
        </>
      )}
    </div>
  )
}

export default BackupInstelling
