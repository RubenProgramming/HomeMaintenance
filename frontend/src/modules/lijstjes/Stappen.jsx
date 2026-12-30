import { useState } from 'react'
import { CheckIcon, PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { createStap, deleteStap, vinkStap } from './api'

// Stappen van een taak: afvinken, toevoegen en weghalen. Alles wordt meteen bewaard, zodat een vinkje
// ook blijft als je het venster sluit zonder Opslaan. onWijzig(stappen): zoals de backend ze nu heeft.
function Stappen({ lijstId, taakId, stappen, onWijzig }) {
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  async function doe(actie) {
    if (bezig) return false
    setBezig(true)
    setFout(null)
    try {
      const lijst = await actie()
      onWijzig(lijst.items.find((t) => t.id === taakId)?.steps ?? [])
      return true
    } catch (err) {
      setFout(err.message)
      return false
    } finally {
      setBezig(false)
    }
  }

  async function voegToe() {
    const titel = tekst.trim()
    if (titel && (await doe(() => createStap(lijstId, taakId, titel)))) setTekst('')
  }

  return (
    <div className="veld">
      <span className="veld__label">Stappen</span>
      {stappen.length > 0 && (
        <ul className="stappen">
          {stappen.map((s) => (
            <li key={s.id} className={s.done ? 'stappen__klaar' : undefined}>
              <button type="button" className={`vinkje ${s.done ? 'vinkje--aan' : ''}`} aria-pressed={s.done} aria-label={`${s.title} ${s.done ? 'weer openzetten' : 'afvinken'}`} onClick={() => doe(() => vinkStap(lijstId, taakId, s.id, !s.done))}>
                <span className="vinkje__rondje"><CheckIcon aria-hidden /></span>
              </button>
              <span className="stappen__titel">{s.title}</span>
              <button type="button" className="btn btn--stil btn--icoon" aria-label={`${s.title} weghalen`} onClick={() => doe(() => deleteStap(lijstId, taakId, s.id))}>
                <XMarkIcon aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="lijstje__nieuw stappen__nieuw">
        <input
          className="invoer"
          value={tekst}
          onChange={(e) => setTekst(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault() // niet het hele formulier opslaan
            voegToe()
          }}
          readOnly={bezig}
          maxLength={200}
          placeholder="Stap toevoegen"
          aria-label="Stap toevoegen"
          autoComplete="off"
          enterKeyHint="done"
        />
        <button type="button" className="btn btn--icoon" aria-label="Stap toevoegen aan taak" onClick={voegToe}><PlusIcon aria-hidden /></button>
      </div>
      {fout && <p className="formfout" role="alert">{fout}</p>}
    </div>
  )
}

export default Stappen
