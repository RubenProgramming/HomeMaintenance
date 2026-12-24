import { GiftIcon } from '@heroicons/react/24/outline'
import { getToeslagen } from './api'
import { tegelTekst } from './regels'

export default {
  naar: '/financien/toeslagen',
  icoon: GiftIcon,
  kleur: '#8a6f35',
  naDeRest: true, // Vermogen zet eerst de standen klaar
  // Zonder antwoord: de backend is nog niet bijgewerkt (de app staat bij een update soms eerder live)
  haal: () => getToeslagen().catch(() => null),
  toon: (jaar) => ({ naam: 'Toeslagen', ...(jaar ? tegelTekst(jaar) : { cijfer: '–', klein: 'even niet beschikbaar' }) }),
}
