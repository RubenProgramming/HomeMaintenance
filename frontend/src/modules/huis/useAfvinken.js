import { completeTask, deleteLog } from './api'
import { bewaarLogFotos } from './bestandregels'
import { vandaagInput, vanInputDatum } from '../../utils/datum'
import { useMelding } from '../../hooks/useMelding'

// Taak afvinken met één tik, met een paar seconden de kans om het terug te draaien.
//
// Gebruik:  const { afvinken, toon, ...melding } = useAfvinken(herlaad)
//           <Melding {...melding} />
// - afvinken(taak, details?): rondt de taak af op vandaag, optioneel met kosten/notitie.
//   fotos: optioneel een lijst Files, die na het afronden bij de logregel komen.
//   Geeft true terug als het gelukt is, zodat een rij zijn animatie kan terugdraaien bij een fout.
// - melding, ongedaan, sluit: voor de <Melding>-component
// - toon: om zelf een melding te tonen in dezelfde plek (zie useTaakActies)
export function useAfvinken(herlaad) {
  const { melding, toon, sluit, ongedaan } = useMelding()

  // details: optioneel { doneAt, performedBy, cost, notes } ("afronden met details")
  async function afvinken(taak, details = {}, fotos = []) {
    try {
      const log = await completeTask(taak._id, { doneAt: vanInputDatum(vandaagInput()), ...details })
      // De taak is af, ook als een foto niet lukt: dat melden we, maar we draaien niets terug
      let fotoFout = null
      if (fotos.length) {
        try {
          await bewaarLogFotos(log._id, { nieuw: fotos })
        } catch (err) {
          fotoFout = err.message
        }
      }
      toon({
        tekst: fotoFout ? `Afgerond: ${taak.title}. Foto niet bewaard: ${fotoFout}` : `Afgerond: ${taak.title}`,
        // Terugdraaien = logregel weg; de backend zet dan ook nextDue terug
        ongedaan: async () => {
          await deleteLog(log._id)
          herlaad()
        },
      })
      herlaad()
      return true
    } catch (err) {
      toon({ tekst: err.message, fout: true })
      return false
    }
  }

  return { afvinken, melding, ongedaan, sluit, toon }
}
