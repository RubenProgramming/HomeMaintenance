import { describe, expect, it } from 'vitest'
import { betaaldIn, contractNaarForm, contractUitForm, naarProcent, vulAan, zzpJaren, zzpWinstSamen } from './regels'

const contract = {
  since: '2027-01-01T00:00:00Z', until: null, salary: 325050, per: '4weeks', hours: 36.5,
  holidayPct: 8.33, holidayMonth: null, yearEndPct: 0, pension: 12000,
}

describe('percentage', () => {
  it('leest komma, punt en procentteken', () => {
    expect(naarProcent('8,33 %')).toBe(8.33)
    expect(naarProcent('')).toBe(0)
    expect(naarProcent('101')).toBeNull()
    expect(naarProcent('acht')).toBeNull()
  })
})

describe('formulier', () => {
  it('geeft hetzelfde contract terug', () => {
    expect(contractUitForm(contractNaarForm(contract))).toEqual(contract)
  })
  it('houdt 0% vakantiegeld op 0, en begint nieuw met 8% in mei', () => {
    expect(contractNaarForm({ ...contract, holidayPct: 0 }).holidayPct).toBe('0')
    expect(contractNaarForm(null)).toMatchObject({ holidayPct: '8', holidayMonth: '5' })
  })
  it('meldt wat er niet klopt', () => {
    const form = contractNaarForm(contract)
    expect(() => contractUitForm({ ...form, salary: '' })).toThrow('bruto loon')
    expect(() => contractUitForm({ ...form, until: '2026-12-31' })).toThrow('einddatum')
  })
})

describe('gelezen contract', () => {
  const niets = { holidayMonthly: false, per: 'month' }
  it('laat staan wat er niet in het document staat', () => {
    const form = { ...contractNaarForm(contract), employer: 'Zelf getypt' }
    expect(vulAan(form, { ...niets, employer: 'Uit document' })).toEqual(form)
  })
  it('neemt loon met de periode over', () => {
    const uit = vulAan(contractNaarForm(contract), { ...niets, salary: 400000, holidayMonth: 6 })
    expect(uit).toMatchObject({ salary: '4000', per: 'month', holidayMonth: '6', holidayPct: '8,33' })
  })
})

it('zegt wanneer het betaald wordt', () => {
  const maanden = (...m) => Array.from({ length: 12 }, (_, i) => ({ month: i + 1, holiday: m.includes(i + 1) ? 1 : 0 }))
  expect(betaaldIn(maanden(5), 'holiday')).toBe('in mei')
  expect(betaaldIn(maanden(5, 8), 'holiday')).toBe('in mei en augustus')
  expect(betaaldIn(maanden(1, 2, 3, 4), 'holiday')).toBe('elke maand')
  expect(betaaldIn(maanden(), 'holiday')).toBeNull()
})

describe('ZZP', () => {
  it('jaren: dit en vorig jaar, en elk jaar met een bedrag', () => {
    expect(zzpJaren({ entries: [{ date: '2023-05-01T00:00:00Z' }, { date: '2026-05-01T00:00:00Z' }] }, 2026)).toEqual([2026, 2025, 2023])
  })

  it('winst samen: verlies telt af, null zonder bedragen', () => {
    const b = (profit, count = 1) => ({ year: { profit, count } })
    expect(zzpWinstSamen([b(500), b(-200), b(0, 0)])).toBe(300)
    expect(zzpWinstSamen([b(0, 0)])).toBeNull()
    expect(zzpWinstSamen([])).toBeNull()
  })
})
