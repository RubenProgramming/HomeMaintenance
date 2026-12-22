// Rekenregels van Vaste lasten in de app (geld.js). Draaien met: npm test
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aandacht, euro, loopt, maandoverzicht, naarCenten, naarInvoer, procent, termijn } from './geld'

const dag = (iso) => `${iso}T00:00:00Z`
const prijs = (amount, perr = 'month', since = '2020-01-01') => ({ amount, per: perr, since: dag(since) })
const contract = (prijzen, velden = {}) => ({ prices: prijzen, kind: 'contract', ...velden })
// Per maand van het jaar wat er van één contract afgaat
const maanden = (c, jaar = 2026) => maandoverzicht([c], jaar).map((m) => m.totaal)
const som = (c, jaar = 2026) => maanden(c, jaar).reduce((a, b) => a + b, 0)

describe('naarCenten', () => {
  it.each([
    ['142,95', 14295],
    ['142.95', 14295],
    ['€ 1.234,50', 123450],
    ['1,234.50', 123450],
    ['15', 1500],
    ['3.250', 325000],
    ['1.234.500', 123450000],
    ['0,1', 10],
    ['  7,05 ', 705],
  ])('%s → %i', (tekst, centen) => expect(naarCenten(tekst)).toBe(centen))

  it.each(['', null, 'abc', '1,234', '12,345', '-5', '1.2.3'])('%s is geen bedrag', (tekst) => {
    expect(naarCenten(tekst)).toBeNull()
  })
})

describe('euro en procent', () => {
  // euro kijkt welke pagina open is (het oogje); in de test is er geen pagina nodig zolang niets verborgen is
  const kaal = (tekst) => tekst.replace(/\u00a0/g, ' ')
  it('zet het minteken voor het euroteken', () => {
    expect(kaal(euro(14295))).toBe('€ 142,95')
    expect(kaal(euro(-14295))).toBe('− € 142,95')
    expect(euro(null)).toBe('–')
  })
  it('toont een plus alleen als je erom vraagt, en nooit een teken bij nul', () => {
    expect(kaal(euro(12000, { rond: true, plus: true }))).toBe('+ € 120')
    expect(kaal(euro(-12000, { rond: true, plus: true }))).toBe('− € 120')
    expect(kaal(euro(-30, { rond: true, plus: true }))).toBe('€ 0')
  })
  it('gebruikt bij procenten dezelfde tekens', () => {
    expect(kaal(procent(0.031))).toBe('+ 3,1%')
    expect(kaal(procent(-0.2))).toBe('− 20%')
  })
})

describe('naarInvoer', () => {
  it('toont hele euro’s zonder centen', () => {
    expect(naarInvoer(1500)).toBe('15')
    expect(naarInvoer(14295)).toBe('142,95')
    expect(naarInvoer(705)).toBe('7,05')
    expect(naarInvoer(null)).toBe('')
  })
})

describe('termijn', () => {
  it('enkelvoud en meervoud', () => {
    expect(termijn(1, 'months')).toBe('1 maand')
    expect(termijn(3, 'months')).toBe('3 maanden')
    expect(termijn(2, 'years')).toBe('2 jaar')
    expect(termijn(null, 'years')).toBeNull()
  })
})

describe('maandoverzicht: een maand telt als het contract er één dag in liep', () => {
  it('heel jaar per maand', () => {
    expect(maanden(contract([prijs(1000)]))).toEqual(Array(12).fill(1000))
  })

  it('begonnen op 30 januari: januari telt mee', () => {
    expect(som(contract([prijs(1000, 'month', '2026-01-30')], { startDate: dag('2026-01-30') }))).toBe(12000)
  })

  it('begonnen op 1 februari: januari niet', () => {
    expect(maanden(contract([prijs(1000, 'month', '2026-02-01')], { startDate: dag('2026-02-01') }))[0]).toBe(0)
  })

  it('opgezegd per 1 januari: januari niet meer', () => {
    expect(som(contract([prijs(1000)], { archivedAt: dag('2026-01-01') }))).toBe(0)
  })

  it('opgezegd per 2 januari: januari nog wel', () => {
    expect(maanden(contract([prijs(1000)], { archivedAt: dag('2026-01-02') }))).toEqual([1000, ...Array(11).fill(0)])
  })

  it('stopt op de einddatum, maar alleen bij "stopt"', () => {
    expect(som(contract([prijs(1000)], { renewal: 'ends', endDate: dag('2026-06-15') }))).toBe(6000)
    expect(som(contract([prijs(1000)], { renewal: 'renews', endDate: dag('2026-06-15') }))).toBe(12000)
  })

  it('nieuw bedrag halverwege de maand geldt vanaf de maand erna', () => {
    const c = contract([prijs(1500, 'month', '2026-07-15'), prijs(1000)])
    expect(maanden(c)).toEqual([...Array(7).fill(1000), ...Array(5).fill(1500)])
  })

  it('eerste bedrag gaat pas later in de startmaand in: dat bedrag', () => {
    const c = contract([prijs(1000, 'month', '2026-03-20')], { startDate: dag('2026-03-01') })
    expect(maanden(c)).toEqual([0, 0, ...Array(10).fill(1000)])
  })

  it('zonder bedragen telt het niet', () => {
    expect(som(contract([]))).toBe(0)
  })
})

describe('maandoverzicht: per kwartaal of jaar gaat het hele bedrag af in de betaalmaand', () => {
  it('per kwartaal vanaf de startmaand, elke 3 maanden', () => {
    const c = contract([prijs(3000, 'quarter', '2025-02-01')], { startDate: dag('2025-02-10') })
    expect(maanden(c)).toEqual([0, 3000, 0, 0, 3000, 0, 0, 3000, 0, 0, 3000, 0])
  })

  it('per jaar in de maand waarin het begon', () => {
    const c = contract([prijs(12000, 'year', '2024-03-10')])
    expect(maanden(c)).toEqual([0, 0, 12000, ...Array(9).fill(0)])
  })

  it('opgezegd vóór de betaalmaand: dat jaar niets meer', () => {
    const c = contract([prijs(12000, 'year', '2024-03-10')], { archivedAt: dag('2026-03-01') })
    expect(som(c)).toBe(0)
  })
})

describe('maandoverzicht: posten', () => {
  it('per maand de posten, grootste eerst', () => {
    const klein = contract([prijs(500)], { name: 'klein' })
    const groot = contract([prijs(2000)], { name: 'groot' })
    const [jan] = maandoverzicht([klein, groot], 2026)
    expect(jan.totaal).toBe(2500)
    expect(jan.posten.map((p) => p.contract.name)).toEqual(['groot', 'klein'])
    expect(jan.posten[0]).toMatchObject({ bedrag: 2000, per: 'month' })
  })
})

describe('loopt en aandacht', () => {
  afterEach(() => vi.useRealTimers())

  it('loopt: niet beëindigd, of opgezegd per een latere datum', () => {
    vi.useFakeTimers({ now: new Date('2026-06-01T12:00:00Z') })
    expect(loopt({})).toBe(true)
    expect(loopt({ archivedAt: dag('2026-07-01') })).toBe(true)
    expect(loopt({ archivedAt: dag('2026-05-01') })).toBe(false)
  })

  it('aandacht: rood binnen 14 dagen, amber tot 60 dagen', () => {
    vi.useFakeTimers({ now: new Date(2026, 5, 1, 12) })
    expect(aandacht({ cancelBy: dag('2026-06-01') })).toMatchObject({ toon: 'rood', tekst: 'Vandaag opzeggen' })
    expect(aandacht({ cancelBy: dag('2026-06-02') })).toMatchObject({ toon: 'rood', tekst: 'Morgen opzeggen' })
    expect(aandacht({ cancelBy: dag('2026-06-15') })).toMatchObject({ toon: 'rood', tekst: 'Opzeggen binnen 14 dagen' })
    expect(aandacht({ cancelBy: dag('2026-06-16') })).toMatchObject({ toon: 'amber' })
    expect(aandacht({ cancelBy: dag('2026-07-31') })).toMatchObject({ toon: 'amber' })
    expect(aandacht({ cancelBy: dag('2026-08-01') })).toBeNull()
    expect(aandacht({ cancelBy: dag('2026-05-31') })).toBeNull()
    expect(aandacht({ renewal: 'ends', nextEnd: dag('2026-05-31') })).toMatchObject({ toon: 'rood', tekst: 'Afgelopen' })
    expect(aandacht({ archivedAt: dag('2026-07-01'), cancelBy: dag('2026-06-01') })).toBeNull()
  })
})
