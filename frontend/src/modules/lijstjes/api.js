// Aanroepen naar backend/modules/lijstjes. Delen gaat via zetGedeeld('lists', …) in api.js.
import { verzoek } from '../../api'

// [{ _id, name, main, sort, ownerId, shared, items: [{ id, title, dueDate, notes, doneAt, steps: [{ id, title, done }] }] }]
// main: de algemene lijst. Elke wijziging van een taak geeft de hele lijst terug.
export const getLijsten = () => verzoek('/lists')
// lijst: { name, shared? }
export const createLijst = (lijst) => verzoek('/lists', { methode: 'POST', body: lijst })
// wijziging: { name } en/of { sort }
export const updateLijst = (id, wijziging) => verzoek(`/lists/${id}`, { methode: 'PATCH', body: wijziging })
export const deleteLijst = (id) => verzoek(`/lists/${id}`, { methode: 'DELETE' })
export const wisAfgerond = (id) => verzoek(`/lists/${id}/done`, { methode: 'DELETE' })

// taak: { title, dueDate?, notes?, done?, position?, steps?: [{ title, done }] }
export const createTaak = (lijstId, taak) => verzoek(`/lists/${lijstId}/items`, { methode: 'POST', body: taak })
export const updateTaak = (lijstId, id, wijziging) => verzoek(`/lists/${lijstId}/items/${id}`, { methode: 'PATCH', body: wijziging })
export const deleteTaak = (lijstId, id) => verzoek(`/lists/${lijstId}/items/${id}`, { methode: 'DELETE' })

export const createStap = (lijstId, taakId, titel) => verzoek(`/lists/${lijstId}/items/${taakId}/steps`, { methode: 'POST', body: { title: titel } })
export const vinkStap = (lijstId, taakId, id, done) => verzoek(`/lists/${lijstId}/items/${taakId}/steps/${id}`, { methode: 'PATCH', body: { done } })
export const deleteStap = (lijstId, taakId, id) => verzoek(`/lists/${lijstId}/items/${taakId}/steps/${id}`, { methode: 'DELETE' })
