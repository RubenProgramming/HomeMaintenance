import { useMelding } from '../../hooks/useMelding'
import { createTaak, deleteTaak, updateLijst, updateTaak } from './api'
import { kopieStappen } from './regels'

// Wat je met een taak kunt doen, met de melding onderin.
// Gebruik:  const { acties, toon, ...melding } = useTaken(herlaad)
//           <Melding {...melding} />
// Elke actie geeft true als het gelukt is; anders staat de fout in de melding.
export function useTaken(herlaad) {
  const { melding, toon, sluit, ongedaan } = useMelding()

  async function doe(actie, bericht) {
    try {
      await actie()
      if (bericht) toon(bericht)
      herlaad()
      return true
    } catch (err) {
      toon({ tekst: err.message, fout: true })
      return false
    }
  }

  const zetKlaar = (lijst, taak, done) => updateTaak(lijst._id, taak.id, { done })

  const acties = {
    sorteren: (lijst, sort) => doe(() => updateLijst(lijst._id, { sort })),
    toevoegen: (lijst, title) => doe(() => createTaak(lijst._id, { title })),
    afvinken: (lijst, taak) =>
      doe(() => zetKlaar(lijst, taak, true), {
        tekst: `Afgerond: ${taak.title}`,
        ongedaan: async () => {
          await zetKlaar(lijst, taak, false)
          herlaad()
        },
      }),
    heropenen: (lijst, taak) => doe(() => zetKlaar(lijst, taak, false)),
    verwijderen: (lijst, taak) =>
      doe(() => deleteTaak(lijst._id, taak.id), {
        tekst: `Verwijderd: ${taak.title}`,
        ongedaan: async () => {
          const { title, dueDate, notes, doneAt } = taak
          await createTaak(lijst._id, { title, dueDate, notes, steps: kopieStappen(taak.steps), done: Boolean(doneAt), position: lijst.items.findIndex((t) => t.id === taak.id) })
          herlaad()
        },
      }),
  }

  return { acties, melding, toon, sluit, ongedaan }
}
