import { DocumentCheckIcon } from '@heroicons/react/24/outline'
import { getPosten } from './api'
import { standaardJaar, telt } from './regels'

export default {
  naar: '/financien/aangifte',
  icoon: DocumentCheckIcon,
  kleur: '#c4572f',
  naDeRest: true, // Vermogen zet eerst de rekeningen klaar bij Aangifte
  haal: () => getPosten(standaardJaar()),
  // Geen bedrag maar iets om af te maken: hoeveel van wat je nodig hebt is er al?
  toon(posten) {
    const naam = `Aangifte ${standaardJaar()}`
    const nodig = posten.filter(telt)
    if (!nodig.length) return { naam, cijfer: 'Beginnen', klein: 'wat je nodig hebt' }
    const binnen = nodig.filter((p) => p.status !== 'expected').length
    if (binnen === nodig.length) return { naam, cijfer: 'Compleet', klein: 'alles is binnen' }
    return { naam, voortgang: { klaar: binnen, totaal: nodig.length, wat: 'binnen' } }
  },
}
