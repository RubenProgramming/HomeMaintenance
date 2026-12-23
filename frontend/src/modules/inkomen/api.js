// Aanroepen naar backend/modules/inkomen: Inkomen: loondienst en eigen onderneming.
import { BASIS, haalPdf, verzoek } from '../../api'

// Loondienst met wat het in dit jaar oplevert: { year, jobs, businesses, total, net }. Bedragen in centen.
// net = schatting ({ tax, year, holiday }), of null zonder tarieven voor dat jaar.
export const getInkomen = (jaar) => verzoek(`/income?year=${jaar}`)
// baan: { employer, startDate, notes, term: { since, salary, per, ... } }
export const createBaan = (baan) => verzoek('/jobs', { methode: 'POST', body: baan })
export const updateBaan = (id, wijzigingen) => verzoek(`/jobs/${id}`, { methode: 'PATCH', body: wijzigingen })
// Echt weg, met alle contracten en documenten
export const deleteBaan = (id) => verzoek(`/jobs/${id}`, { methode: 'DELETE' })

// Contracten van een baan, elk met een ingangsdatum. Alle drie geven de baan terug.
export const createLoonContract = (baanId, contract) => verzoek(`/jobs/${baanId}/terms`, { methode: 'POST', body: contract })
export const updateLoonContract = (baanId, id, contract) => verzoek(`/jobs/${baanId}/terms/${id}`, { methode: 'PUT', body: contract })
export const deleteLoonContract = (baanId, id) => verzoek(`/jobs/${baanId}/terms/${id}`, { methode: 'DELETE' })

// Claude leest een arbeidscontract (PDF) voor het formulier; er wordt niets opgeslagen.
export function leesArbeidscontract(bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek('/jobs/lezen', { methode: 'POST', body: formulier })
}
export function addLoonDocument(baanId, id, bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek(`/jobs/${baanId}/terms/${id}/document`, { methode: 'POST', body: formulier })
}
export const getLoonDocumentPdf = (baanId, id) => haalPdf(`${BASIS}/jobs/${baanId}/terms/${id}/document`)

// ---------- Eigen onderneming (ZZP) ----------
// Losse ontvangsten en kosten op datum. Alles geeft de onderneming terug, met de cijfers van dit jaar.
// bedrijf: { name, form, kvk, kor, notes }; boeking: { kind: 'revenue' | 'cost', date, amount, description }
export const createBedrijf = (bedrijf) => verzoek('/businesses', { methode: 'POST', body: bedrijf })
export const updateBedrijf = (id, wijzigingen) => verzoek(`/businesses/${id}`, { methode: 'PATCH', body: wijzigingen })
export const deleteBedrijf = (id) => verzoek(`/businesses/${id}`, { methode: 'DELETE' })
export const createBoeking = (bedrijfId, boeking) => verzoek(`/businesses/${bedrijfId}/entries`, { methode: 'POST', body: boeking })
export const updateBoeking = (bedrijfId, id, boeking) => verzoek(`/businesses/${bedrijfId}/entries/${id}`, { methode: 'PUT', body: boeking })
export const deleteBoeking = (bedrijfId, id) => verzoek(`/businesses/${bedrijfId}/entries/${id}`, { methode: 'DELETE' })
