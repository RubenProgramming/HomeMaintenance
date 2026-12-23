import { ChartPieIcon } from '@heroicons/react/24/outline'
import { heleEuros } from '../../utils/geld'
import { getVermogen } from './api'

export default {
  naar: '/financien/vermogen',
  icoon: ChartPieIcon,
  kleur: '#6b8a35',
  haal: getVermogen,
  toon({ accounts, now }) {
    const naam = 'Vermogen'
    if (!accounts.length) return { naam, cijfer: 'Toevoegen', klein: 'je rekeningen' }
    const mist = now.missing.length
    return { naam, cijfer: heleEuros(now.total), klein: mist ? `${mist} zonder stand` : 'na aftrek van schulden' }
  },
}
