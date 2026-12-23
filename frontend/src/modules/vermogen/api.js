// Aanroepen naar backend/modules/vermogen: Vermogen: rekeningen en hun standen.
import { verzoek } from '../../api'

// Rekeningen waarvan je kunt betalen: [{ _id, name, last4, contractCount }]
export const getRekeningen = () => verzoek('/accounts')
export const createRekening = (rekening) => verzoek('/accounts', { methode: 'POST', body: rekening })
export const updateRekening = (id, wijzigingen) => verzoek(`/accounts/${id}`, { methode: 'PATCH', body: wijzigingen })
// Contracten van deze rekening blijven, maar zonder rekening. De cijfers bij Aangifte gaan mee weg.
export const deleteRekening = (id) => verzoek(`/accounts/${id}`, { methode: 'DELETE' })
// Stand op een datum: { date, amount }. In box 3 komt die van 1 januari en 31 december ook bij Aangifte.
export const zetStand = (id, stand) => verzoek(`/accounts/${id}/balances`, { methode: 'PUT', body: stand })
export const deleteStand = (id, datum) => verzoek(`/accounts/${id}/balances/${datum}`, { methode: 'DELETE' })
// Gaat op in de andere rekening (doelId), met contracten, standen en cijfers bij Aangifte
export const voegRekeningSamen = (id, doelId) => verzoek(`/accounts/${id}/merge`, { methode: 'POST', body: { into: doelId } })
// Alles bij elkaar: { now, accounts: [{ ..., current, balances, years }], history }. Bedragen in centen.
export const getVermogen = () => verzoek('/wealth')
