// Rekenregels van Belasting in de app (belasting.js). Draaien met: npm test
import { describe, expect, it } from 'vitest'
import { aangifteGroepen, delenOverzicht, giftNaarForm, giftUitForm, metTeken, standaardJaar, zzpStukken, zzpWinst } from './belasting'

const deel = (id, posten) => delenOverzicht(posten).find((d) => d.id === id)
const groep = (id, posten, sleutel) => aangifteGroepen(deel(id, posten)).find((g) => g.sleutel === sleutel)

describe('ZZP', () => {
  it('stukken: balans alleen bij onderneming, geen btw met KOR', () => {
    expect(zzpStukken({ form: 'other' }).map((s) => s.id)).toEqual(['results', 'vat1', 'vat2', 'vat3', 'vat4'])
    expect(zzpStukken({ form: 'enterprise', kor: true }).map((s) => s.id)).toEqual(['results', 'balance'])
  })

  it('winst = omzet − kosten, mag negatief', () => {
    expect(zzpWinst({ revenue: 10000, costs: 2500 })).toBe(7500)
    expect(zzpWinst({ revenue: 1000, costs: 2500 })).toBe(-1500)
    expect(zzpWinst({ revenue: 1000 })).toBeNull()
    expect(zzpWinst(undefined)).toBeNull()
  })
})

describe('metTeken', () => {
  it('schuld telt af, onderneming telt met winst of verlies', () => {
    expect(metTeken({ kind: 'bank', asset: 'debt', amount: 5000 })).toBe(-5000)
    expect(metTeken({ kind: 'bank', amount: 5000 })).toBe(5000) // zonder type: bankrekening
    expect(metTeken({ kind: 'income', income: 'business', business: { revenue: 1000, costs: 3000 } })).toBe(-2000)
    expect(metTeken({ kind: 'income', income: 'business', amount: 700, business: {} })).toBe(700)
    expect(metTeken({ kind: 'gift', amount: null })).toBe(0)
  })
})

describe('standaardJaar', () => {
  it('tot en met juni vorig jaar, daarna het lopende jaar', () => {
    expect(standaardJaar(new Date(2027, 0, 15))).toBe(2026)
    expect(standaardJaar(new Date(2027, 5, 30))).toBe(2026)
    expect(standaardJaar(new Date(2027, 6, 1))).toBe(2027)
  })
})

describe('delenOverzicht', () => {
  it('telt binnen en verwacht, "niet nodig" telt niet', () => {
    const posten = [
      { kind: 'gift', status: 'received' },
      { kind: 'care', status: 'expected' },
      { kind: 'home', status: 'skipped' },
    ]
    expect(deel('aftrek', posten)).toMatchObject({ binnen: 1, totaal: 2, nodig: 1 })
  })

  it('Overig alleen als er iets in staat', () => {
    expect(delenOverzicht([]).map((d) => d.id)).toEqual(['inkomen', 'aftrek', 'box3'])
    expect(delenOverzicht([{ kind: 'other', status: 'expected' }]).map((d) => d.id)).toContain('overig')
  })
})

describe('aangifteGroepen: box 3', () => {
  const posten = [
    { kind: 'bank', asset: 'bank', amount: 100000, status: 'received' },
    { kind: 'bank', amount: 50000, status: 'expected' }, // zonder type = bankrekening
    { kind: 'bank', asset: 'bank', amount: 999999, status: 'skipped' },
    { kind: 'bank', asset: 'investment', amount: 200000, status: 'received', box3: { dividendTaxNl: 1500, foreignTax: 300 } },
    { kind: 'bank', asset: 'investment', amount: 100000, status: 'received', box3: { dividendTaxNl: 500 } },
    { kind: 'bank', asset: 'debt', amount: 30000, status: 'received' },
  ]

  it('stand op 1 januari per type opgeteld, zonder "niet nodig"', () => {
    expect(groep('box3', posten, 'bank').totaal).toMatchObject({ centen: 150000, aftrek: false })
    expect(groep('box3', posten, 'investment').totaal.centen).toBe(300000)
    expect(groep('box3', posten, 'debt').totaal).toMatchObject({ centen: 30000, aftrek: true })
  })

  it('beleggingen: dividend- en bronbelasting in de voet', () => {
    expect(groep('box3', posten, 'investment').voet).toEqual([
      { label: 'Ingehouden dividendbelasting', centen: 2000, wat: 'Dividendbelasting' },
      { label: 'Buitenlandse bronbelasting', centen: 300, wat: 'Bronbelasting' },
    ])
  })

  it('lege groepen vallen weg, en zonder bedragen is het totaal null', () => {
    const g = aangifteGroepen(deel('box3', [{ kind: 'bank', amount: null, status: 'expected' }]))
    expect(g.map((x) => x.sleutel)).toEqual(['bank'])
    expect(g[0].totaal.centen).toBeNull()
  })
})

describe('aangifteGroepen: giften', () => {
  it('alleen gewone giften', () => {
    const posten = [
      { kind: 'gift', amount: 5000, status: 'received' },
      { kind: 'gift', amount: 2000, status: 'received', gift: { anbi: false } }, // geen ANBI: telt niet
    ]
    expect(groep('aftrek', posten, 'gift').totaal).toEqual({ centen: 5000, wat: 'Gewone giften' })
  })

  it('gewone en periodieke apart in de voet', () => {
    const posten = [
      { kind: 'gift', amount: 5000, status: 'received' },
      { kind: 'gift', amount: 12000, periodic: true, status: 'expected', gift: { anbi: true } },
      { kind: 'gift', amount: 3000, periodic: true, status: 'received' },
    ]
    const g = groep('aftrek', posten, 'gift')
    expect(g.totaal).toEqual({ centen: 20000, wat: 'Giften' })
    expect(g.voet).toEqual([
      { label: 'Gewone giften · 1', centen: 5000, wat: 'Gewone giften' },
      { label: 'Periodieke giften · 2', centen: 15000, wat: 'Periodieke giften' },
    ])
  })
})

describe('aangifteGroepen: inkomen', () => {
  it('loon opgeteld, loonheffing samen en waarschuwing bij twee keer heffingskorting', () => {
    const posten = [
      { kind: 'income', amount: 4000000, status: 'received', wage: { wageTax: 900000, taxCredit: true } },
      { kind: 'income', income: 'salary', amount: 1000000, status: 'received', wage: { wageTax: 300000, taxCredit: true } },
    ]
    const g = groep('inkomen', posten, 'salary')
    expect(g.totaal.centen).toBe(5000000)
    expect(g.voet).toEqual([{ label: 'Ingehouden loonheffing, samen', centen: 1200000, wat: 'Loonheffing' }])
    expect(g.letOp).toMatch(/bijbetalen/)
  })

  it('onderneming: omzet, kosten en verlies per bedrijf', () => {
    const posten = [
      { kind: 'income', income: 'business', title: 'A', status: 'expected', business: { revenue: 1000, costs: 3000 } },
      { kind: 'income', income: 'business', title: 'B', status: 'expected', business: { revenue: 5000, costs: 1000 } },
    ]
    const voet = groep('inkomen', posten, 'business').voet
    expect(voet.map((v) => [v.label, v.centen])).toEqual([
      ['A: Omzet', 1000], ['A: Kosten', 3000], ['A: Verlies', 2000],
      ['B: Omzet', 5000], ['B: Kosten', 1000], ['B: Winst', 4000],
    ])
  })
})

describe('gift formulier', () => {
  it('heen en terug; de akte alleen bij een periodieke gift', () => {
    const gift = { anbi: true, rsin: '123', deed: 'notarial', deedNumber: 'A1', deedStart: '2026-01-01T00:00:00Z', deedYears: 5 }
    expect(giftUitForm(giftNaarForm(gift, true))).toEqual(gift)
    expect(giftUitForm(giftNaarForm(gift, false))).toEqual({ anbi: true, rsin: '123' })
    expect(giftNaarForm(null, false)).toMatchObject({ anbi: true, rsin: '', deed: 'private', deedYears: '5' })
  })
})
