import { deleteAssetDefinitief, getAssetOmvang } from './api'
import { useApi } from '../../hooks/useApi'
import VerwijderSheet from '../../ui/VerwijderSheet'

// Bevestiging voor het definitief verwijderen van een (gearchiveerd) apparaat.
// Laat zien wat er verdwijnt, want dit is niet terug te draaien.
// onVerwijderd(): daarna, bijv. terug naar de lijst
function DefinitiefVerwijderenSheet({ apparaat, onVerwijderd, onSluit }) {
  const { data: omvang } = useApi(() => getAssetOmvang(apparaat._id))
  const delen = omvang && [
    omvang.taken && `${omvang.taken} ${omvang.taken === 1 ? 'taak' : 'taken'}`,
    omvang.logs && `${omvang.logs} ${omvang.logs === 1 ? 'logregel' : 'logregels'}`,
  ].filter(Boolean)

  return (
    <VerwijderSheet
      titel="Definitief verwijderen?"
      actie={() => deleteAssetDefinitief(apparaat._id)}
      uit={!omvang}
      onVerwijderd={onVerwijderd}
      onSluit={onSluit}
      tip="Wil je het alleen uit beeld, laat het dan in het archief staan."
    >
      <strong>{apparaat.name}</strong> verdwijnt definitief{delen?.length ? `, samen met ${delen.join(' en ')}` : ''}.
    </VerwijderSheet>
  )
}

export default DefinitiefVerwijderenSheet
