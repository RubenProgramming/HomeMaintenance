import { heleEuros } from '../../utils/geld'

// Teksten voor wat de backend uitrekende (backend/modules/toeslagen/overzicht.py).

export const STATUSSEN = [
  ['', 'Nog niet geregeld'],
  ['done', 'Aangevraagd, of ik krijg het al'],
  ['dismissed', 'Niet nodig'],
]

// Eén label per toeslag, hooguit: eerst wat aandacht vraagt
export function label(toeslag) {
  if (toeslag.change) return { toon: 'amber', tekst: 'Klopt niet meer' }
  if (toeslag.status === 'done') return { tekst: 'Geregeld' }
  if (toeslag.status === 'dismissed') return { tekst: 'Niet nodig' }
  if (toeslag.outcome === 'missing') return { toon: 'info', tekst: 'Gegevens missen' }
  return null
}

const KORT = { missing: 'Invullen', check: 'Narekenen' }

// Wat er rechts in de lijst staat: het bedrag, of anders kort waarom niet
export const uitkomst = (toeslag) => (toeslag.outcome === 'yes' ? heleEuros(toeslag.monthly) : (KORT[toeslag.outcome] ?? toeslag.short ?? 'Geen recht'))

const PLEKKEN = {
  income: { naar: '/financien/inkomen', tekst: 'Vul je inkomen in bij Inkomen' },
  assets: { naar: '/financien/vermogen', tekst: 'Vul de stand van je rekeningen in bij Vermogen' },
}
const SITUATIE = { naar: '/instellingen/situatie', tekst: 'Vul Mijn situatie aan' }

// Waar je moet zijn voor wat er nog mist: elke plek één keer
export const waarInvullen = (benefits) => [...new Set(benefits.flatMap((t) => t.missing).map((wat) => PLEKKEN[wat] ?? SITUATIE))]

// Bovenaan de pagina, onder het totaal
export function totaalTekst({ benefits, monthly, openMonthly }) {
  if (!monthly) return benefits.some((t) => t.outcome === 'missing') ? 'nog niet compleet' : 'volgens je gegevens'
  if (!openMonthly) return 'per maand, alles is geregeld'
  return openMonthly < monthly ? `per maand, waarvan ${heleEuros(openMonthly)} nog aan te vragen` : 'per maand, ongeveer'
}

// Op de tegel bij Mijn financiën
export function tegelTekst({ benefits, monthly, openMonthly, year }) {
  if (benefits.some((t) => t.change)) return { cijfer: 'Nakijken', klein: 'er klopt iets niet meer' }
  if (monthly) return { cijfer: heleEuros(monthly), klein: openMonthly ? 'per maand mogelijk' : 'per maand' }
  if (benefits.some((t) => t.outcome === 'missing')) return { cijfer: 'Bekijken', klein: 'waar je recht op hebt' }
  return { cijfer: 'Geen', klein: `volgens je gegevens in ${year}` }
}
