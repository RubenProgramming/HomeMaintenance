// Aanroepen naar backend/modules/aangifte: Aangifte: wat je per jaar nodig hebt.
import { BASIS, haalPdf, verzoek } from '../../api'

// Jaren met posten, plus dit en vorig jaar (nieuwste eerst)
export const getBelastingjaren = () => verzoek('/tax/years')
// Posten van een jaar. Terugkerende posten van vorig jaar staan er vanzelf als "verwacht" bij.
export const getPosten = (jaar) => verzoek(`/tax/items?year=${jaar}`)
export const createPost = (post) => verzoek('/tax/items', { methode: 'POST', body: post })
export const updatePost = (id, wijzigingen) => verzoek(`/tax/items/${id}`, { methode: 'PATCH', body: wijzigingen })
// Weg met documenten. Kwam hij van vorig jaar, dan komt hij ook niet meer terug.
export const deletePost = (id) => verzoek(`/tax/items/${id}`, { methode: 'DELETE' })

// PDF of foto bij een post bewaren (een verwachte post is daarna binnen). Geeft de post terug.
export function addPostDocument(id, bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek(`/tax/items/${id}/documents`, { methode: 'POST', body: formulier })
}
export const deletePostDocument = (id, fileId) => verzoek(`/tax/items/${id}/documents/${fileId}`, { methode: 'DELETE' })
// Adres van het bestand zelf (voor <img> of om te openen; de sleutel zet de proxy erbij)
export const postDocumentUrl = (id, fileId) => `${BASIS}/tax/items/${id}/documents/${fileId}`
export const getPostDocumentPdf = (id, fileId) => haalPdf(postDocumentUrl(id, fileId))

// Claude leest een jaaropgave, kwitantie of rekening (PDF of foto); er wordt niets opgeslagen.
// → { kind, title, counterparty, amount, date, year, periodic, notes }
export function leesStuk(bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek('/tax/lezen', { methode: 'POST', body: formulier })
}
// Claude leest een bewaard document (antwoord wordt bewaard; opnieuw = nog een keer laten lezen)
export const leesPostDocument = (id, fileId, opnieuw = false) =>
  verzoek(`/tax/items/${id}/documents/${fileId}/lezen?opnieuw=${opnieuw}`, { methode: 'POST' })

// Alles van een jaar als ZIP: per soort een map met de documenten, plus overzicht.csv
export const belastingZipUrl = (jaar) => `${BASIS}/tax/years/${jaar}/zip`
