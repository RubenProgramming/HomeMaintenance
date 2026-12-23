// Aanroepen naar backend/modules/huis: Mijn huis: apparaten, bestanden, handleidingen, taken en logboek.
import { BASIS, haalPdf, verzoek } from '../../api'

// ---------- Apparaten ----------

export const getAssets = (inclusiefGearchiveerd = false) =>
  verzoek(`/assets?include_archived=${inclusiefGearchiveerd}`)

export const getAsset = (id) => verzoek(`/assets/${id}`)

export const createAsset = (asset) =>
  verzoek('/assets', { methode: 'POST', body: asset })

export const updateAsset = (id, wijzigingen) =>
  verzoek(`/assets/${id}`, { methode: 'PATCH', body: wijzigingen })

export const archiveAsset = (id) =>
  verzoek(`/assets/${id}`, { methode: 'DELETE' })

export const restoreAsset = (id) =>
  verzoek(`/assets/${id}/restore`, { methode: 'POST' })

// Wat er verdwijnt bij definitief verwijderen: { taken, logs }
export const getAssetOmvang = (id) => verzoek(`/assets/${id}/omvang`)

// Definitief weg, met taken en logboek. Alleen voor een gearchiveerd apparaat.
export const deleteAssetDefinitief = (id) =>
  verzoek(`/assets/${id}/definitief`, { methode: 'DELETE' })

// ---------- Bestanden en logfoto's ----------

// soort: typeplate, warranty, receipt, photo of other (zie utils/bestanden.js). Geeft het apparaat terug.
export function addAssetBestand(assetId, bestand, soort) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  formulier.append('soort', soort)
  return verzoek(`/assets/${assetId}/bestanden`, { methode: 'POST', body: formulier })
}

export function updateAssetBestand(assetId, fileId, soort) {
  const formulier = new FormData()
  formulier.append('soort', soort)
  return verzoek(`/assets/${assetId}/bestanden/${fileId}`, { methode: 'PATCH', body: formulier })
}

export const deleteAssetBestand = (assetId, fileId) =>
  verzoek(`/assets/${assetId}/bestanden/${fileId}`, { methode: 'DELETE' })

// Foto bij een logregel (na afvinken of vastleggen). Geeft de logregel terug.
export function addLogFoto(logId, foto) {
  const formulier = new FormData()
  formulier.append('bestand', foto)
  return verzoek(`/logs/${logId}/fotos`, { methode: 'POST', body: formulier })
}

export const deleteLogFoto = (logId, fileId) =>
  verzoek(`/logs/${logId}/fotos/${fileId}`, { methode: 'DELETE' })

// Adres van een bestand of logfoto zelf (voor <img> of om te openen; de sleutel zet de proxy erbij)
export const bestandUrl = (fileId) => `${BASIS}/bestanden/${fileId}`
export const getBestandPdf = (fileId) => haalPdf(bestandUrl(fileId))

// ---------- Handleiding ----------

// bron: een File (PDF) of een link (string). Vervangt een eerdere handleiding. Geeft het apparaat terug.
export function addHandleiding(assetId, bron) {
  const formulier = new FormData()
  if (typeof bron === 'string') formulier.append('url', bron)
  else formulier.append('bestand', bron)
  return verzoek(`/assets/${assetId}/handleiding`, { methode: 'POST', body: formulier })
}

export const deleteHandleiding = (assetId) =>
  verzoek(`/assets/${assetId}/handleiding`, { methode: 'DELETE' })

// Claude leest de handleiding: { tasks: [...], brand, model, specs }. Wordt bewaard;
// opnieuw = true laat hem nog een keer lezen (kost weer een paar cent).
export const getHandleidingVoorstellen = (assetId, opnieuw = false) =>
  verzoek(`/assets/${assetId}/handleiding/voorstellen?opnieuw=${opnieuw}`, { methode: 'POST' })

// De PDF zelf, zoals de lezer in de app hem vraagt (ui/PdfLezer.jsx)
export const handleidingBron = (assetId) => ({
  sleutel: `handleiding-${assetId}`,
  laad: () => haalPdf(`${BASIS}/assets/${assetId}/handleiding`),
})

// ---------- Taken ----------

export const getTasks = () => verzoek('/tasks')

export const getUpcomingTasks = () => verzoek('/tasks/upcoming')

export const createTask = (taak) =>
  verzoek('/tasks', { methode: 'POST', body: taak })

export const completeTask = (taakId, log) =>
  verzoek(`/tasks/${taakId}/done`, { methode: 'POST', body: log })

// wijzigingen: alleen wat verandert, bijv. { title } of { nextDue } (uitstellen)
export const updateTask = (taakId, wijzigingen) =>
  verzoek(`/tasks/${taakId}`, { methode: 'PATCH', body: wijzigingen })

// "Verwijderen" = archiveren; met restoreTask zet je hem terug
export const archiveTask = (taakId) =>
  verzoek(`/tasks/${taakId}`, { methode: 'DELETE' })

export const restoreTask = (taakId) =>
  verzoek(`/tasks/${taakId}/restore`, { methode: 'POST' })

// ---------- Logboek ----------

export const getLogs = (assetId) => verzoek(`/assets/${assetId}/logs`)

// Wie er eerder onderhoud deed, vaakst gebruikt eerst (voorstellen bij "Door wie")
export const getUitvoerders = () => verzoek('/logs/uitvoerders')

// Los onderhoud vastleggen (reparatie, storing): log = { title, doneAt, performedBy, cost, notes }
export const createLog = (assetId, log) =>
  verzoek(`/assets/${assetId}/logs`, { methode: 'POST', body: log })

// Logregel achteraf corrigeren; alleen de meegestuurde velden veranderen.
// Verandert de datum van de laatste afvinking, dan rekent de backend de volgende datum opnieuw uit.
export const updateLog = (logId, wijzigingen) =>
  verzoek(`/logs/${logId}`, { methode: 'PATCH', body: wijzigingen })

// Logregel definitief verwijderen. Ook "ongedaan maken" na afvinken: was dit de laatste
// afvinking van een taak, dan zet de backend nextDue van die taak terug.
export const deleteLog = (logId) => verzoek(`/logs/${logId}`, { methode: 'DELETE' })
