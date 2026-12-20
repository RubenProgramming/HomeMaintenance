import { addLogFoto, deleteLogFoto } from '../api'

// Bestanden kiezen en voorbereiden voor uploaden: bij de belasting, bij een apparaat en bij
// foto's in het logboek.

export const isAfbeelding = (document) => document.contentType.startsWith('image/')
export const ACCEPTEER = 'application/pdf,.pdf,image/jpeg,image/png,image/webp'
export const MAX_MB = 30

// Foto's van een telefoon zijn vaak 5–10 MB. Verkleinen naar hoogstens 2400 px (JPEG): scherp
// genoeg om te lezen, kleiner om te bewaren, en Claude neemt foto's tot 5 MB.
// PDF's en kleine foto's blijven zoals ze zijn. Lukt het niet (oude browser), dan het origineel.
const MAX_PX = 2400
export async function verklein(bestand) {
  if (!/^image\/(jpeg|png|webp)$/.test(bestand.type) || bestand.size < 1.5 * 1024 * 1024) return bestand
  try {
    const beeld = await createImageBitmap(bestand, { imageOrientation: 'from-image' })
    const schaal = Math.min(1, MAX_PX / Math.max(beeld.width, beeld.height))
    const doek = document.createElement('canvas')
    doek.width = Math.round(beeld.width * schaal)
    doek.height = Math.round(beeld.height * schaal)
    doek.getContext('2d').drawImage(beeld, 0, 0, doek.width, doek.height)
    beeld.close()
    const blob = await new Promise((klaar) => doek.toBlob(klaar, 'image/jpeg', 0.85))
    if (!blob || blob.size >= bestand.size) return bestand
    return new File([blob], bestand.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return bestand
  }
}

// Gekozen bestanden controleren en verkleinen → { bestanden } of { fout }
export async function voorbereiden(lijst) {
  const gekozen = [...(lijst ?? [])]
  const klaar = await Promise.all(gekozen.map(verklein))
  const teGroot = klaar.find((f) => f.size > MAX_MB * 1024 * 1024)
  return teGroot ? { fout: `${teGroot.name} is groter dan ${MAX_MB} MB` } : { bestanden: klaar }
}

// Alleen foto's (bij een logregel). capture is er niet: dan kun je op een telefoon kiezen
// tussen camera en fotorol.
export const ACCEPTEER_FOTO = 'image/jpeg,image/png,image/webp'

// Soorten bestanden bij een apparaat (zelfde sleutels als models.BestandSoort), in de volgorde van het keuzemenu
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
