// Aanroepen naar backend/modules/lasten: Vaste lasten: contracten, verzekeringen en abonnementen.
import { BASIS, haalPdf, verzoek } from '../../api'

// Contracten, verzekeringen en abonnementen. Bedragen in centen.
// De backend rekent mee: currentPrice, monthly (centen per maand), nextEnd, cancelBy.
export const getContracten = (inclusiefBeeindigd = false) => verzoek(`/contracts?include_archived=${inclusiefBeeindigd}`)
export const getContract = (id) => verzoek(`/contracts/${id}`)
export const createContract = (contract) => verzoek('/contracts', { methode: 'POST', body: contract })
export const updateContract = (id, wijzigingen) => verzoek(`/contracts/${id}`, { methode: 'PATCH', body: wijzigingen })
// Opgezegd of afgelopen per een datum (ISO, zonder = nu). Tot die datum telt het nog mee; blijft bewaard.
export const beeindigContract = (id, per = null) =>
  verzoek(`/contracts/${id}${per ? `?per=${encodeURIComponent(per)}` : ''}`, { methode: 'DELETE' })
export const herstelContract = (id) => verzoek(`/contracts/${id}/restore`, { methode: 'POST' })
export const deleteContractDefinitief = (id) => verzoek(`/contracts/${id}/definitief`, { methode: 'DELETE' })

// Polis of contract (PDF). Claude leest de gegevens voor het formulier, er wordt niets opgeslagen.
// → { kind, name, provider, reference, category, prices, startDate, endDate, renewal, ..., notes, page }
export function leesPolis(bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek('/contracts/lezen', { methode: 'POST', body: formulier })
}

// Document bij een contract bewaren (vervangt een eerder document). Geeft het contract terug.
export function addContractDocument(id, bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek(`/contracts/${id}/document`, { methode: 'POST', body: formulier })
}
export const deleteContractDocument = (id) => verzoek(`/contracts/${id}/document`, { methode: 'DELETE' })
// Claude leest het bewaarde document (wordt bewaard; opnieuw = nog een keer laten lezen)
export const leesContractDocument = (id, opnieuw = false) =>
  verzoek(`/contracts/${id}/document/lezen?opnieuw=${opnieuw}`, { methode: 'POST' })

export const getContractDocumentPdf = (id) => haalPdf(`${BASIS}/contracts/${id}/document`)
