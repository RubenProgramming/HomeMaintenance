import { useEffect, useRef, useState } from 'react'
import { startVerzoek, verzoekKlaar } from '../utils/start'
import { zetStoring } from '../utils/verbinding'

// Een eigen "hook": herbruikbare logica voor data ophalen.
// Elke pagina heeft dezelfde drie toestanden nodig: laden, fout, of data.
// In plaats van dat overal opnieuw te schrijven, staat het hier één keer.
//
// Gebruik:  const { data, laden, traag, fout, herlaad } = useApi(() => getAsset(id), id, { bewaar: `apparaat:${id}` })
//
// - laadFunctie: een functie die een Promise teruggeeft (uit api.js)
// - sleutel: als deze waarde verandert, wordt opnieuw geladen (bijv. het id uit de URL)
// - bewaar: naam waaronder het antwoord onthouden wordt. Kom je terug op dezelfde pagina,
//   dan staat alles er meteen en wordt op de achtergrond ververst (geen laadblokken).
// - traag: true als het laden langer dan 0,3 s duurt. Pas dan een laadblok tonen;
//   korter laden zie je dan niet (anders knippert het).
// - herlaad(): opnieuw ophalen, bijvoorbeeld na het opslaan. De oude data blijft staan tot
//   de nieuwe binnen is.

const geheugen = new Map() // bewaar-naam → laatste antwoord (zolang de app open is)
const TRAAG_NA = 300 // ms

// Wat er onthouden is, voor een pagina die alvast iets kan tonen (bijv. een apparaat uit Mijn huis)
export function bewaard(naam) {
  return geheugen.get(naam)
}

export function useApi(laadFunctie, sleutel = null, { bewaar } = {}) {
  const [antwoord, setAntwoord] = useState(() => ({ bewaar, data: bewaar ? (geheugen.get(bewaar) ?? null) : null }))
  const [laden, setLaden] = useState(true)
  const [traag, setTraag] = useState(false)
  const [fout, setFout] = useState(null)
  const [versie, setVersie] = useState(0) // +1 = "haal opnieuw op"

  // Andere bewaar-naam (bijv. van apparaat A naar B): niet de data van A tonen,
  // maar wat we van B onthouden hebben (of niets)
  const data = antwoord.bewaar === bewaar ? antwoord.data : bewaar ? (geheugen.get(bewaar) ?? null) : null

  // De nieuwste laadFunctie bewaren zonder dat het effect daardoor steeds opnieuw draait
  const laadRef = useRef(laadFunctie)
  useEffect(() => {
    laadRef.current = laadFunctie
  })

  useEffect(() => {
    // "actief" voorkomt dat een oud, traag antwoord een nieuwer antwoord overschrijft
    // (bijv. als je snel van apparaat A naar B klikt)
    let actief = true
    startVerzoek() // het startscherm wacht op dit verzoek (alleen bij het opstarten)
    const klok = setTimeout(() => actief && setTraag(true), TRAAG_NA)
    laadRef.current()
      .then((resultaat) => {
        if (bewaar) geheugen.set(bewaar, resultaat)
        if (!actief) return
        setAntwoord({ bewaar, data: resultaat })
        setFout(null)
        zetStoring(null)
      })
      .catch((err) => {
        if (!actief) return
        setFout(err.message)
        // Staat er nog wat we onthouden hadden, dan toont de pagina dat; AppShell zegt dat het oud kan zijn
        if (bewaar && geheugen.has(bewaar)) zetStoring(err.message)
      })
      .finally(() => {
        clearTimeout(klok)
        if (actief) {
          setLaden(false)
          setTraag(false)
        }
        verzoekKlaar()
      })
    // Deze "cleanup" draait als de sleutel verandert of de pagina verdwijnt
    return () => {
      actief = false
      clearTimeout(klok)
    }
  }, [sleutel, versie, bewaar])

  function herlaad() {
    setLaden(true)
    setVersie((v) => v + 1)
  }

  return { data, laden, traag, fout, herlaad }
}
