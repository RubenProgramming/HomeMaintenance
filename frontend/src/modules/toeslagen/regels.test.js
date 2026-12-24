import { expect, test } from 'vitest'
import { label, tegelTekst, totaalTekst, waarInvullen } from './regels'

const t = (rest) => ({ outcome: 'no', status: null, change: null, ...rest })

test('hooguit één label, en wat aandacht vraagt gaat voor', () => {
  expect(label(t({ status: 'done', change: 'Je krijgt te veel' })).tekst).toBe('Klopt niet meer')
  expect(label(t({ status: 'done' })).tekst).toBe('Geregeld')
  expect(label(t({ outcome: 'missing' })).tekst).toBe('Gegevens missen')
  expect(label(t({ outcome: 'yes' }))).toBe(null)
})

test('het totaal zegt wat je nog kunt aanvragen', () => {
  const jaar = { benefits: [t({ outcome: 'yes' })], monthly: 20000, year: 2027 }
  expect(totaalTekst({ ...jaar, openMonthly: 0 })).toBe('per maand, alles is geregeld')
  expect(totaalTekst({ ...jaar, openMonthly: 5000 })).toMatch(/waarvan €.50 nog aan te vragen/)
  expect(totaalTekst({ ...jaar, monthly: 0, openMonthly: 0, benefits: [t({ outcome: 'missing' })] })).toBe('nog niet compleet')
})

test('de tegel: nakijken gaat voor het bedrag', () => {
  const jaar = { benefits: [t({ outcome: 'yes', change: 'x' })], monthly: 20000, openMonthly: 0, year: 2027 }
  expect(tegelTekst(jaar).cijfer).toBe('Nakijken')
  expect(tegelTekst({ ...jaar, benefits: [t()], monthly: 0 }).cijfer).toBe('Geen')
})

test('elke plek waar nog iets mist staat er één keer', () => {
  const missen = [t({ missing: ['birthDate', 'partner', 'income'] }), t({ missing: ['income', 'rent'] }), t({ missing: [] })]
  expect(waarInvullen(missen).map((p) => p.naar)).toEqual(['/instellingen/situatie', '/financien/inkomen'])
})
