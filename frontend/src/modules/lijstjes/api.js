// Aanroepen naar backend/modules/lijstjes. Delen gaat via zetGedeeld('lists', …) in api.js.
import { verzoek } from '../../api'

// [{ _id, name, main, ownerId, shared, items: [{ id, title, dueDate, notes, doneAt }] }]
// main: de algemene lijst. Elke wijziging van een taak geeft de hele lijst terug.
export const getLijsten = () => verzoek('/lists')
// lijst: { name, shared? }
export const createLijst = (lijst) => verzoek('/lists', { methode: 'POST', body: lijst })
export const updateLijst = (id, naam) => verzoek(`/lists/${id}`, { methode: 'PATCH', body: { name: naam } })
export const deleteLijst = (id) => verzoek(`/lists/${id}`, { methode: 'DELETE' })
export const wisAfgerond = (id) => verzoek(`/lists/${id}/done`, { methode: 'DELETE' })

// taak: { title, dueDate?, notes?, done?, position? }
export const createTaak = (lijstId, taak) => verzoek(`/lists/${lijstId}/items`, { methode: 'POST', body: taak })
export const updateTaak = (lijstId, id, wijziging) => verzoek(`/lists/${lijstId}/items/${id}`, { methode: 'PATCH', body: wijziging })
export const deleteTaak = (lijstId, id) => verzoek(`/lists/${lijstId}/items/${id}`, { methode: 'DELETE' })
