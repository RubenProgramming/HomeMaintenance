import { useState } from 'react'
import { deleteAssetDefinitief, getAssetOmvang } from '../api'
import { useApi } from '../hooks/useApi'
import Sheet from './Sheet'
import './Formulier.css'

// Bevestiging voor het definitief verwijderen van een (gearchiveerd) apparaat.
// Laat zien wat er verdwijnt, want dit is niet terug te draaien.
// onVerwijderd(): daarna, bijv. terug naar de lijst
function DefinitiefVerwijderenSheet({ apparaat, onVerwijderd, onSluit }) {
  const { data: omvang } = useApi(() => getAssetOmvang(apparaat._id))
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)

  async function verwijder(sluit) {
    setBezig(true)
    setFout(null)
    try {
      await deleteAssetDefinitief(apparaat._id)
      sluit()
      onVerwijderd()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  const delen = omvang && [
    omvang.taken && `${omvang.taken} ${omvang.taken === 1 ? 'taak' : 'taken'}`,
    omvang.logs && `${omvang.logs} ${omvang.logs === 1 ? 'logregel' : 'logregels'}`,
  ].filter(Boolean)

  return (
    <Sheet
      titel="Definitief verwijderen"
      onSluit={onSluit}
      focusVeld={false}
      voet={({ sluit }) => (
        <>
          <button type="button" className="btn" onClick={sluit}>Annuleren</button>
          <button type="button" className="btn btn--gevaar" disabled={bezig || !omvang} onClick={() => verwijder(sluit)}>
            {bezig ? 'Verwijderen…' : 'Definitief verwijderen'}
          </button>
        </>
      )}
    >
      <div className="velden">
        <p>
          <strong>{apparaat.name}</strong> verdwijnt helemaal
          {delen?.length ? `, samen met ${delen.join(' en ')}` : ''}.
        </p>
        <p className="gedempt-tekst">Dit is niet terug te draaien. Wil je het alleen uit beeld, laat het dan in het archief staan.</p>
        {fout && <p className="formfout">{fout}</p>}
      </div>
    </Sheet>
  )
}

export default DefinitiefVerwijderenSheet
