import { verklein } from '../../utils/bestanden'
import { addLogFoto, deleteLogFoto } from './api'

// Alleen foto's (bij een logregel). capture is er niet: dan kun je op een telefoon kiezen
// tussen camera en fotorol.
export const ACCEPTEER_FOTO = 'image/jpeg,image/png,image/webp'

// Soorten bestanden bij een apparaat (zelfde sleutels als BestandSoort in de backend), in de volgorde van het keuzemenu
export const BESTAND_SOORTEN = {
  typeplate: 'Typeplaatje',
  warranty: 'Garantiebewijs',
  receipt: 'Aankoopbon',
  photo: 'Foto',
  other: 'Overig',
}

// Foto's bij een logregel bewaren, na het aanmaken of bewerken van die regel.
// nieuw: gekozen Files (worden eerst verkleind), weg: fileId's die eruit moeten.
// Gooit de eerste fout door; wat al gelukt is, blijft bewaard.
export async function bewaarLogFotos(logId, { nieuw = [], weg = [] }) {
  for (const fileId of weg) await deleteLogFoto(logId, fileId)
  for (const foto of nieuw) await addLogFoto(logId, await verklein(foto))
}
