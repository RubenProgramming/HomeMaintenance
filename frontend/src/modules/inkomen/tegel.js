import { BriefcaseIcon } from '@heroicons/react/24/outline'
import { heleEuros } from '../../utils/geld'
import { getInkomen } from './api'
import { zzpWinstSamen } from './regels'

export default {
  naar: '/financien/inkomen',
  icoon: BriefcaseIcon,
  kleur: '#4f7d95',
  haal: () => getInkomen(new Date().getFullYear()),
  toon(inkomen) {
    const naam = 'Inkomen'
    // Zonder month: de backend is nog niet bijgewerkt (de app staat bij een update soms eerder live)
    const { gross, net } = inkomen.month ?? { gross: null, net: null }
    if (inkomen.jobs.length) {
      return { naam, cijfer: heleEuros(net ?? gross), klein: net === null ? 'bruto per maand' : 'netto per maand' }
    }
    // Alleen ZZP, geen loondienst: geen vast bedrag per maand, dus de winst van dit jaar
    if (inkomen.businesses?.length) {
      return { naam, cijfer: heleEuros(zzpWinstSamen(inkomen.businesses) ?? 0), klein: `winst in ${inkomen.year}` }
    }
    return { naam, cijfer: 'Toevoegen', klein: 'je loon of ZZP' }
  },
}
