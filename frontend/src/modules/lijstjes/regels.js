import { dagenTot } from '../../utils/datum'

// Moet vandaag, of had al gemoeten
export const isNu = (taak) => taak.dueDate != null && dagenTot(taak.dueDate) <= 0

// Wat nog moet: vandaag en te laat eerst (oudste datum bovenaan), daarna de nieuwste taak bovenaan
export function openTaken(lijst) {
  const open = lijst.items.filter((t) => !t.doneAt).reverse()
  const nu = open.filter(isNu).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  return [...nu, ...open.filter((t) => !isNu(t))]
}

// Wat af is, laatst afgevinkt bovenaan
export const afgerond = (lijst) => lijst.items.filter((t) => t.doneAt).sort((a, b) => b.doneAt.localeCompare(a.doneAt))

// "1 van 3 stappen", of null zonder stappen
export function stappenKlaar({ steps }) {
  return steps?.length ? `${steps.filter((s) => s.done).length} van ${steps.length} ${steps.length === 1 ? 'stap' : 'stappen'}` : null
}

// Stappen zoals een nieuwe taak ze meekrijgt (bij verplaatsen of terugzetten)
export const kopieStappen = (stappen = []) => stappen.map(({ title, done }) => ({ title, done }))

export function aantalOpen(aantal) {
  if (aantal === 0) return 'Niets te doen'
  return `${aantal} ${aantal === 1 ? 'taak' : 'taken'} open`
}

// Eén zin onder de titel: wat is er vandaag?
export function samenvatting(lijsten) {
  const open = lijsten.flatMap(openTaken)
  const nu = open.filter(isNu).length
  if (nu > 0) return `${nu} ${nu === 1 ? 'taak' : 'taken'} voor vandaag.`
  return open.length ? 'Niets dat vandaag moet.' : 'Alles is klaar.'
}
