import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { draai, teksten } from './nepScriptable'
import { widgetScript } from './script'

const SCRIPT = widgetScript({ adres: 'https://backend.example/widget/onderhoud', code: 'geheim$&', app: 'https://app.example' })
const taak = (title, due, asset = 'Ketel') => ({ title, asset, due })
const TAKEN = [taak('Bijvullen', '2026-12-27'), taak('Filter', '2026-12-30', 'Afzuigkap'), taak('Ontkalken', '2027-01-06', 'Koffie'), taak('Beurt', '2027-03-01')]
const goed = (taken) => ({ status: 200, taken })

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 10), toFake: ['Date'] })
})
afterEach(() => vi.useRealTimers())

test('adres, code en app staan in het script en niets blijft open', async () => {
  expect(SCRIPT).not.toMatch(/__[A-Z]+__/)
  const { verzoeken, widget, klaar } = await draai(SCRIPT, { antwoord: goed(TAKEN) })
  expect(verzoeken[0].adres).toBe('https://backend.example/widget/onderhoud')
  expect(verzoeken[0].headers).toEqual({ Authorization: 'Bearer geheim$&' })
  expect(widget.url).toBe('https://app.example')
  expect(klaar).toBe(true)
})

test('te laat en binnen een week telt als open, dringendste eerst', async () => {
  const { widget } = await draai(SCRIPT, { formaat: 'large', antwoord: goed(TAKEN) })
  expect(teksten(widget)).toEqual([
    'Onderhoud', '3', 'Bijvullen', '3 dagen te laat', ' · Ketel', 'Filter', 'Vandaag', ' · Afzuigkap', 'Ontkalken', '6 jan 2027', ' · Koffie',
  ])
})

test('past niet alles, dan staat erbij hoeveel er nog zijn', async () => {
  const { widget } = await draai(SCRIPT, { formaat: 'small', antwoord: goed(TAKEN) })
  expect(teksten(widget)).toEqual(['Onderhoud', '3', 'Bijvullen', '3 dagen te laat', 'Filter', 'Vandaag', 'en nog 1'])
})

test('niets open: alles bij, met wat hierna komt', async () => {
  const { widget } = await draai(SCRIPT, { antwoord: goed(TAKEN.slice(3)) })
  expect(teksten(widget)).toEqual(['Onderhoud', 'Alles bij', 'Hierna: Beurt', '1 mrt 2027'])
  expect(teksten((await draai(SCRIPT, { antwoord: goed([]) })).widget)).toEqual(['Onderhoud', 'Alles bij'])
})

test.each([
  ['accessoryCircular', ['3', 'klussen']],
  ['accessoryInline', ['3 klussen open']],
  ['accessoryRectangular', ['Bijvullen', '3 dagen te laat', 'en nog 2']],
])('toegangsscherm %s', async (formaat, verwacht) => {
  expect(teksten((await draai(SCRIPT, { formaat, antwoord: goed(TAKEN) })).widget)).toEqual(verwacht)
})

test('in Scriptable zelf zie je een voorbeeld', async () => {
  expect(teksten((await draai(SCRIPT, { formaat: null, antwoord: goed(TAKEN) })).widget)).toContain('Bijvullen')
})

test('zonder verbinding: de vorige stand, met de dagen van nu', async () => {
  const { schijf } = await draai(SCRIPT, { antwoord: goed(TAKEN) })
  vi.setSystemTime(new Date(2026, 11, 31, 10))
  for (const antwoord of ['geen verbinding', { status: 503, taken: { detail: 'storing' } }]) {
    const regels = teksten((await draai(SCRIPT, { antwoord, schijf })).widget)
    expect(regels).toContain('4 dagen te laat')
    expect(regels.at(-1)).toBe('Geen verbinding, stand van 30 dec')
  }
  expect(teksten((await draai(SCRIPT, { antwoord: 'geen verbinding' })).widget).at(-1)).toBe('Geen verbinding met Mijn huis.')
})

test('ingetrokken: geen oude taken meer, ook niet op de schijf', async () => {
  const { schijf } = await draai(SCRIPT, { antwoord: goed(TAKEN) })
  const { widget } = await draai(SCRIPT, { antwoord: { status: 401, taken: { detail: 'x' } }, schijf })
  expect(teksten(widget).at(-1)).toMatch(/Niet meer gekoppeld/)
  expect(schijf.size).toBe(0)
})
