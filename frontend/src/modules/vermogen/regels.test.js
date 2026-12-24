import { describe, expect, it } from 'vitest'
import { bedragUitForm } from '../../utils/geld'
import { bijdrage, oudeStanden, vermogenGroepen, verschilDitJaar } from './regels'

const nu = new Date('2026-12-21T12:00:00Z')
const rek = (type, amount, extra) => ({ type, current: amount == null ? null : { date: '2026-12-01T00:00:00Z', amount }, ...extra })
const op = (jaar, total, missing = []) => ({ date: `${jaar}T00:00:00Z`, total, missing })

describe('vermogen', () => {
  it('trekt schulden en de hypotheek af', () => {
    expect(bijdrage(rek('debt', 500))).toBe(-500)
    expect(bijdrage(rek('mortgage', 500))).toBe(-500)
    expect(bijdrage(rek('savings', 500))).toBe(500)
    expect(bijdrage(rek('savings', null))).toBeNull()
  })

  it('groepeert, telt op en laat opgeheven rekeningen weg', () => {
    const groepen = vermogenGroepen(
      [rek('payment', 100), rek('savings', 200), rek('home', 900), rek('mortgage', 400), rek('investment', null), rek('payment', 50, { closedAt: '2026-05-01T00:00:00Z' })],
      nu,
    )
    expect(groepen.map((g) => [g.id, g.rekeningen.length, g.totaal])).toEqual([['bank', 2, 300], ['beleggingen', 1, null], ['huis', 1, 900], ['schulden', 1, -400]])
  })

  it('vindt standen van meer dan een half jaar oud', () => {
    const op = (date, extra) => ({ type: 'savings', current: { date, amount: 1 }, ...extra })
    const oud = op('2026-01-01T00:00:00Z')
    const ouder = op('2025-01-01T00:00:00Z')
    expect(oudeStanden([oud, op('2026-12-01T00:00:00Z'), ouder, rek('savings', null), op('2025-01-01T00:00:00Z', { closedAt: '2026-05-01T00:00:00Z' })], nu)).toEqual([ouder, oud])
  })

  it('toont het verschil alleen als alle standen bekend zijn', () => {
    expect(verschilDitJaar({ now: op('2026-12-21', 150), history: [op('2026-01-01', 100)] })).toBe(50)
    expect(verschilDitJaar({ now: op('2026-12-21', 150), history: [op('2026-01-01', 100, ['Sparen'])] })).toBeNull()
    expect(verschilDitJaar({ now: op('2026-12-21', 150), history: [] })).toBeNull()
  })

  it('leest bedragen en noemt het veld bij een fout', () => {
    expect(bedragUitForm('1.250,50', 'Stand nu')).toBe(125050)
    expect(bedragUitForm(' ', 'Stand nu')).toBeNull()
    expect(() => bedragUitForm('veel', 'Stand nu')).toThrow('Stand nu')
  })
})
