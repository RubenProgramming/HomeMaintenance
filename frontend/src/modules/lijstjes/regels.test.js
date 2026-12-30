import { expect, test } from 'vitest'
import { vandaagInput, vanInputDatum, verschuif } from '../../utils/datum'
import { aantalOpen, afgerond, openTaken, samenvatting, stappenKlaar } from './regels'

const over = (dagen) => vanInputDatum(verschuif(vandaagInput(), { dagen }))
const lijst = (...items) => ({ items: items.map((t) => ({ dueDate: null, doneAt: null, ...t })) })
const titels = (taken) => taken.map((t) => t.title)

test('vandaag en te laat eerst, daarna de nieuwste bovenaan', () => {
  const l = lijst({ title: 'oud' }, { title: 'vandaag', dueDate: over(0) }, { title: 'later', dueDate: over(9) }, { title: 'te laat', dueDate: over(-3) }, { title: 'nieuw' })
  expect(titels(openTaken(l))).toEqual(['te laat', 'vandaag', 'nieuw', 'later', 'oud'])
})

test('wat af is staat apart, laatst afgevinkt bovenaan', () => {
  const l = lijst({ title: 'a', doneAt: '2026-01-01T10:00:00Z' }, { title: 'b' }, { title: 'c', doneAt: '2026-01-02T10:00:00Z' })
  expect(titels(afgerond(l))).toEqual(['c', 'a'])
  expect(titels(openTaken(l))).toEqual(['b'])
})

test('samenvatting', () => {
  expect(samenvatting([lijst()])).toBe('Alles is klaar.')
  expect(samenvatting([lijst({ title: 'a' })])).toBe('Niets dat vandaag moet.')
  expect(samenvatting([lijst({ title: 'a', dueDate: over(0) }), lijst({ title: 'b', dueDate: over(-1) })])).toBe('2 taken voor vandaag.')
  expect([0, 1, 2].map(aantalOpen)).toEqual(['Niets te doen', '1 taak open', '2 taken open'])
})

test('stappen', () => {
  expect(stappenKlaar({ steps: [] })).toBe(null)
  expect(stappenKlaar({ steps: [{ done: true }] })).toBe('1 van 1 stap')
  expect(stappenKlaar({ steps: [{ done: true }, { done: false }, { done: false }] })).toBe('1 van 3 stappen')
})

test('sorteren, met vandaag en te laat altijd bovenaan', () => {
  const l = lijst({ title: 'zaal' }, { title: 'Émile bellen' }, { title: 'taak 10' }, { title: 'Taak 2' }, { title: 'vandaag', dueDate: over(0) })
  expect(titels(openTaken({ ...l, sort: 'alphabet' }))).toEqual(['vandaag', 'Émile bellen', 'Taak 2', 'taak 10', 'zaal'])
  expect(titels(openTaken({ ...l, sort: 'oldest' }))).toEqual(['vandaag', 'zaal', 'Émile bellen', 'taak 10', 'Taak 2'])
  expect(titels(l.items)[0]).toBe('zaal') // de lijst zelf verandert niet
})
