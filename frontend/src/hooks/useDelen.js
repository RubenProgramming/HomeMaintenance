import { useContext } from 'react'
import { LockClosedIcon, UsersIcon } from '@heroicons/react/20/solid'
import { zetGedeeld } from '../api'
import { AppContext } from '../ui/appContext'
import { vanWie } from '../utils/huishouden'

// Delen met je huishouden, voor de pagina van een contract, rekening, werkgever of onderneming.
//
// Gebruik:  const delen = useDelen('contracts', contract, { onGewijzigd, onFout })
// - delen.actie: voor in het ⋯-menu, of false als er niets te delen valt
// - delen.vanMij: alleen dan verwijderen aanbieden
// - delen.tekst: voor in de gegevens (['Gedeeld', delen.tekst])
export function useDelen(soort, ding, { onGewijzigd, onFout }) {
  const { huishouden } = useContext(AppContext)
  const wie = vanWie(ding, huishouden)

  async function zet(gedeeld) {
    try {
      await zetGedeeld(soort, ding._id, gedeeld)
      onGewijzigd(gedeeld ? `Gedeeld met ${wie.anderen}` : 'Alleen jij ziet dit weer')
    } catch (err) {
      onFout(err.message)
    }
  }

  return {
    ...wie,
    actie: wie.samen && wie.vanMij && (ding.shared
      ? { label: 'Weer privé maken', icoon: LockClosedIcon, onKies: () => zet(false) }
      : { label: 'Delen met huishouden', icoon: UsersIcon, onKies: () => zet(true) }),
  }
}

// Of er bij iets een labeltje hoort (ui/VanWie.jsx). Zonder valt de regel onder de naam weg.
export function useHeeftLabel() {
  const { huishouden } = useContext(AppContext)
  return (ding) => Boolean(vanWie(ding, huishouden).label)
}
