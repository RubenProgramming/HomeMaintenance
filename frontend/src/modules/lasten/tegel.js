import { BanknotesIcon } from '@heroicons/react/24/outline'
import { heleEuros, loopt } from '../../utils/geld'
import { getContracten } from './api'

export default {
  naar: '/financien/lasten',
  icoon: BanknotesIcon,
  kleur: '#a8742a',
  haal: () => getContracten(),
  toon(contracten) {
    const naam = 'Vaste lasten'
    const lopend = contracten.filter(loopt)
    if (!lopend.length) return { naam, cijfer: 'Toevoegen', klein: 'wat je vast betaalt' }
    return { naam, cijfer: heleEuros(lopend.reduce((t, c) => t + c.monthly, 0)), klein: 'per maand' }
  },
}
