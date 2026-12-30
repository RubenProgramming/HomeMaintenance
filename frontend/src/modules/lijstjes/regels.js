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
