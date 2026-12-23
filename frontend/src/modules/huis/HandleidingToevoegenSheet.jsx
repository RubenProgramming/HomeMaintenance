import { useRef, useState } from 'react'
import { DocumentArrowUpIcon } from '@heroicons/react/20/solid'
import { addHandleiding } from './api'
import FormVoet from '../../ui/FormVoet'
import Sheet from '../../ui/Sheet'
import '../../ui/Formulier.css'

const MAX_MB = 30

// Handleiding toevoegen: een PDF van je telefoon of computer, of een link.
// Een link mag direct naar de PDF wijzen, of naar een pagina van de fabrikant waar de PDF op staat.
function HandleidingToevoegenSheet({ apparaat, onToegevoegd, onSluit }) {
  const [bestand, setBestand] = useState(null)
  const [link, setLink] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const kiezer = useRef(null)

  function kies(e) {
    const f = e.target.files?.[0]
    setFout(null)
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) {
      setFout(`Dit bestand is groter dan ${MAX_MB} MB`)
      return
    }
    setBestand(f)
    setLink('')
  }

  async function opslaan(e, sluit) {
    e.preventDefault()
    if (!bestand && !link.trim()) {
      setFout('Kies een PDF of plak een link')
      return
    }
    setBezig(true)
    setFout(null)
    try {
      await addHandleiding(apparaat._id, bestand ?? link.trim())
      onToegevoegd()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel={apparaat.manual ? 'Andere handleiding' : 'Handleiding toevoegen'}
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="handleiding-form" knop="Toevoegen" bezig={bezig} bezigTekst={bestand ? 'Uploaden…' : 'Ophalen…'} />}
    >
      {({ sluit }) => (
        <form id="handleiding-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          <p className="gedempt-tekst">
            Je leest hem daarna in de app, en Claude kan onderhoud, merk en specificaties van {apparaat.name} eruit halen.
          </p>

          <div className="veld">
            <span className="veld__label">PDF-bestand</span>
            <input ref={kiezer} type="file" accept="application/pdf,.pdf" hidden onChange={kies} />
            <button type="button" className="btn btn--groot" onClick={() => kiezer.current.click()} disabled={bezig}>
              <DocumentArrowUpIcon aria-hidden />
              <span className="handleiding__bestandnaam">{bestand ? bestand.name : 'PDF kiezen'}</span>
            </button>
            {bestand && <span className="veld__hint cijfers">{(bestand.size / 1024 / 1024).toFixed(1)} MB</span>}
          </div>

          <label className="veld">
            <span className="veld__label">Of een link</span>
            <input
              className="invoer"
              type="url"
              inputMode="url"
              value={link}
              onChange={(e) => {
                setLink(e.target.value)
                if (e.target.value) setBestand(null)
              }}
              placeholder="https://…/handleiding.pdf"
              disabled={bezig}
            />
            <span className="veld__hint">Een directe PDF-link, of de pagina van de fabrikant waar de PDF op staat.</span>
          </label>

          {apparaat.manual && <p className="veld__hint">De huidige handleiding wordt vervangen.</p>}
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default HandleidingToevoegenSheet
