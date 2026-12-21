import { describe, expect, it } from 'vitest'
import { loonVerschil } from './belasting'
import { box3Samen, box3Vak, invullijst, voortgang } from './invullijst'

const post = (kind, title, amount, extra = {}) => ({ _id: `${kind}-${title}`, kind, title, amount, status: 'received', ...extra })
const lijst = (posten, rekeningen = []) => invullijst({ posten, rekeningen, jaar: 2026 })
const vakken = (secties, id) => secties.find((s) => s.id === id)?.groepen.flatMap((g) => g.vakken) ?? []

describe('invullijst', () => {
  it('volgt de volgorde van de aangifte en laat lege onderdelen en "niet nodig" weg', () => {
    const secties = lijst([post('bank', 'Sparen', 100), post('home', 'WOZ-beschikking', 300), post('income', 'Jaaropgave', 200), post('care', 'Tandarts', 50, { status: 'skipped' })])
    expect(secties.map((s) => s.id)).toEqual(['inkomen', 'woning', 'box3'])
  })

  it('zegt wat er bij loon ontbreekt; een lege arbeidskorting telt niet als ontbrekend', () => {
    const { klaar, totaal, mist } = voortgang(lijst([post('income', 'Jaaropgave', 5000, { wage: {} })]))
    expect([klaar, totaal, mist.map((v) => v.label)]).toEqual([2, 3, ['Ingehouden loonheffing']])
  })

  it('telt alleen ANBI-giften op, en niet als er een bedrag ontbreekt', () => {
    const a = post('gift', 'A', 1000)
    expect(vakken(lijst([a, post('gift', 'B', 500), post('gift', 'C', 900, { gift: { anbi: false } })]), 'aftrek')[0].centen).toBe(1500)
    expect(vakken(lijst([a, post('gift', 'B', null)]), 'aftrek')[0]).toMatchObject({ centen: null, mist: 'Bedrag van B ontbreekt' })
  })

  it('periodieke gift heeft een RSIN en transactienummer nodig', () => {
    const v = vakken(lijst([post('gift', 'Kerk', 1000, { periodic: true, gift: { rsin: '123' } })]), 'aftrek')
    expect(v.map((x) => [x.label, x.tekst ?? x.centen, Boolean(x.mist)])).toEqual([['Bedrag', 1000, false], ['RSIN', '123', false], ['Transactienummer', undefined, true]])
  })

  it('haalt de hypotheekschuld op 31 december uit Vermogen', () => {
    const r = (balances) => [{ _id: 'h', type: 'mortgage', name: 'Hypotheek', balances }]
    expect(vakken(lijst([], r([{ date: '2027-01-01T00:00:00Z', amount: 900 }])), 'woning')[0].centen).toBe(900)
    expect(vakken(lijst([], r([{ date: '2026-06-01T00:00:00Z', amount: 900 }])), 'woning')[0].mist).toBeTruthy()
  })

  it('waarschuwt als de hypotheek uit Vaste lasten komt (rente en aflossing samen)', () => {
    expect(vakken(lijst([post('home', 'Hypotheek', 12000, { linked: true })]), 'woning')[0].letOp).toBeTruthy()
    expect(vakken(lijst([post('home', 'Hypotheek', 12000, { linked: true, amountOverride: true })]), 'woning')[0].letOp).toBeUndefined()
  })
})

describe('box 3', () => {
  it('kiest het vak', () => {
    expect(box3Vak(post('bank', 'x', 1, { box3: { accountNumber: 'LT12 3456' } }))).toBe('bankBuiten')
    expect(box3Vak(post('bank', 'x', 1, { box3: { accountNumber: 'NL12INGB' } }))).toBe('bankNl')
    expect(box3Vak(post('bank', 'x', 1))).toBe('bankNl')
    expect(box3Vak(post('bank', 'x', 1, { asset: 'other' }), { type: 'crypto' })).toBe('crypto')
    expect(box3Vak(post('bank', 'x', 1, { asset: 'other' }))).toBe('other')
  })

  it('trekt alleen schuld boven de drempel af', () => {
    const p = [post('bank', 'a', 6_000_000), post('bank', 'b', 480_000, { asset: 'debt' })]
    expect(box3Samen(p, 2026)).toEqual({ saldo: 5_900_000, vrij: 5_935_700, eronder: true })
    expect(box3Samen([...p, post('bank', 'c', null)], 2026)).toBeNull()
    expect(box3Samen(p, 2031)).toBeNull()
  })
})

it('jaaropgave naast de verwachting: tot 1% is geen verschil', () => {
  expect(loonVerschil({ amount: 10050, expectedAmount: 10000 })).toBe(0)
  expect(loonVerschil({ amount: 9000, expectedAmount: 10000 })).toBe(-1000)
  expect(loonVerschil({ amount: null, expectedAmount: 10000 })).toBeNull()
})
