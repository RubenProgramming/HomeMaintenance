import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { openTaken } from '../modules/lijstjes/regels'
import { draai, teksten } from './nepScriptable'
import { widgetScript } from './script'

const SCRIPT = widgetScript({ server: 'https://backend.example', code: 'geheim$&', app: 'https://app.example' })
const taak = (title, due, asset = 'Ketel') => ({ title, asset, due })
const TAKEN = [taak('Bijvullen', '2026-12-27'), taak('Filter', '2026-12-30', 'Afzuigkap'), taak('Ontkalken', '2027-01-06', 'Koffie'), taak('Beurt', '2027-03-01')]
const todo = (title, due = null) => ({ title, due })
const TODOS = [todo('Lamp'), todo('Bellen', '2026-12-29'), todo('Bank', '2027-01-02'), todo('Auto'), todo('Verf'), todo('Glas')]

// Een server die onthoudt wat je toevoegt
function huis({ taken = TAKEN, items = TODOS, sort = 'newest', bij = () => 201 } = {}) {
  const lijst = { name: 'Algemeen', sort, items: [...items] }
  return async (adres, verzoek) => {
    if (verzoek.method === 'POST') {
      const status = bij()
      if (status === 201) lijst.items.push(todo(JSON.parse(verzoek.body).title))
      return { status, json: {} }
    }
    return { status: 200, json: adres.endsWith('/widget/onderhoud') ? taken : lijst }
  }
}
const offline = async () => { throw new Error('offline') }
const alles = async (opties) => teksten((await draai(SCRIPT, { server: huis(), ...opties })).widget)
const zoekUrl = (vak) => vak.delen?.flatMap((d) => [d.url, ...(zoekUrl(d) ?? [])]).filter(Boolean)

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 10), toFake: ['Date'] })
})
afterEach(() => vi.useRealTimers())

test('server, code en app staan in het script en niets blijft open', async () => {
  expect(SCRIPT).not.toMatch(/__[A-Z]+__/)
  const { verzoeken, widget, klaar } = await draai(SCRIPT, { server: huis() })
  expect(verzoeken.map((v) => v.adres)).toEqual(['https://backend.example/widget/onderhoud', 'https://backend.example/widget/lijstjes'])
  for (const v of verzoeken) expect(v.headers).toEqual({ Authorization: 'Bearer geheim$&' })
  expect(widget.url).toBe('https://app.example')
  expect(klaar).toBe(true)
})

test('groot: de eerste vijf van de lijst, daaronder het onderhoud', async () => {
  expect(await alles()).toEqual([
    'Algemeen', '6', '+ Taak', 'Bellen', '1 dag te laat', 'Glas', 'Verf', 'Auto', 'Bank', 'zaterdag',
    'Onderhoud', '3', 'Bijvullen', '3 dagen te laat', ' · Ketel', 'Filter', 'Vandaag', ' · Afzuigkap', 'Ontkalken', '6 jan 2027', ' · Koffie',
  ])
})

test('middel en klein', async () => {
  expect(await alles({ formaat: 'medium' })).toEqual([
    'Algemeen', '6', '+', 'Bellen', 'Glas', 'Verf', 'Auto', 'Onderhoud', '3', 'Bijvullen', '3 dagen te laat', 'Filter', 'Vandaag',
  ])
  expect(await alles({ formaat: 'small' })).toEqual(['Algemeen', '6', 'Bellen', 'Glas', 'Verf', '3 onderhoud'])
})

test.each(['newest', 'oldest', 'alphabet'])('volgorde %s: vandaag en te laat blijven bovenaan', async (sort) => {
  const getoond = (await alles({ server: huis({ sort }), formaat: 'small' })).slice(2, 5)
  expect(getoond).toEqual({ newest: ['Bellen', 'Glas', 'Verf'], oldest: ['Bellen', 'Lamp', 'Bank'], alphabet: ['Bellen', 'Auto', 'Bank'] }[sort])
  // Zelfde volgorde als de app
  const items = TODOS.map(({ title, due }) => ({ title, doneAt: null, dueDate: due && `${due}T00:00:00Z` }))
  expect(openTaken({ sort, items }).slice(0, 3).map((t) => t.title)).toEqual(getoond)
})

test('niets open', async () => {
  const server = huis({ taken: TAKEN.slice(3), items: [] })
  expect(await alles({ server })).toEqual(['Algemeen', '+ Taak', 'Niets te doen', 'Onderhoud', 'Alles bij', 'Hierna: Beurt, 1 mrt 2027'])
  expect(await alles({ server, formaat: 'small' })).toEqual(['Algemeen', 'Niets te doen', 'Onderhoud is bij'])
})

test.each([
  ['accessoryCircular', ['3', 'klussen']],
  ['accessoryInline', ['3 klussen open']],
  ['accessoryRectangular', ['Bijvullen', '3 dagen te laat', 'en nog 2']],
])('toegangsscherm %s blijft over onderhoud gaan', async (formaat, verwacht) => {
  expect(await alles({ formaat })).toEqual(verwacht)
})

test('+ opent dit script met een invoerveld, en niet op een kleine widget', async () => {
  for (const formaat of ['medium', 'large']) {
    expect(zoekUrl((await draai(SCRIPT, { formaat, server: huis() })).widget)).toEqual(['scriptable:///run/Mijn%20huis?actie=toevoegen'])
  }
  expect(zoekUrl((await draai(SCRIPT, { formaat: 'small', server: huis() })).widget)).toEqual([])
})

const TOEVOEGEN = { formaat: null, parameters: { actie: 'toevoegen' } }

test('toevoegen: één taak, of meteen nog een, en daarna de nieuwe stand', async () => {
  const uit = await draai(SCRIPT, { ...TOEVOEGEN, server: huis(), invoer: [['  Melk ', 'Toevoegen en nog een'], ['Brood', 'Toevoegen']] })
  const post = uit.verzoeken.filter((v) => v.method === 'POST')
  expect(post.map((v) => JSON.parse(v.body))).toEqual([{ title: 'Melk' }, { title: 'Brood' }])
  expect(post[0].headers).toEqual({ Authorization: 'Bearer geheim$&', 'Content-Type': 'application/json' })
  expect(uit.vensters.map((v) => v.tekst)).toEqual(['', ''])
  expect(teksten(uit.widget)).toEqual(expect.arrayContaining(['Brood', 'Melk']))
})

test('toevoegen: annuleren of niets typen bewaart niets', async () => {
  const uit = await draai(SCRIPT, { ...TOEVOEGEN, server: huis(), invoer: [[' ', 'Toevoegen'], ['Melk', 'Annuleren']] })
  expect(uit.verzoeken.filter((v) => v.method === 'POST')).toEqual([])
})

test('toevoegen mislukt: zeg waarom en houd vast wat je typte', async () => {
  const antwoorden = [500, 401, 409, 201]
  const invoer = [['Melk', 'Toevoegen'], [null, 'Toevoegen'], [null, 'Toevoegen'], [null, 'Toevoegen']]
  const uit = await draai(SCRIPT, { ...TOEVOEGEN, server: huis({ bij: () => antwoorden.shift() }), invoer })
  expect(uit.vensters.map((v) => v.tekst ?? v.uitleg)).toEqual([
    '', 'Er ging iets mis. Probeer het nog eens.', 'Melk', 'Niet meer gekoppeld. Maak in Mijn huis een nieuw script.',
    'Melk', 'Je lijst is vol. Wis eerst afgeronde taken in Mijn huis.', 'Melk',
  ])
  const zonder = await draai(SCRIPT, { ...TOEVOEGEN, server: offline, invoer: [['Melk', 'Toevoegen'], [null, 'Annuleren']] })
  expect(zonder.vensters[1].uitleg).toMatch(/Geen verbinding/)
})

test.each([
  ['parameter', { opdracht: ' Melk\nen brood ' }],
  ['tekst', { opdrachtTeksten: [' Melk\nen brood '] }],
])('via Opdrachten, als %s: bewaart de taak en antwoordt met tekst, zonder iets te openen', async (_, invoer) => {
  const uit = await draai(SCRIPT, { formaat: null, server: huis(), ...invoer })
  expect(uit.verzoeken.map((v) => [v.method, v.body])).toEqual([['POST', '{"title":"Melk en brood"}']])
  expect(uit).toMatchObject({ antwoord: 'Toegevoegd: Melk en brood', vensters: [], klaar: true })
  expect(uit.widget).toBeUndefined()
})

test('via Opdrachten: lukt het niet, dan staat er waarom en wat je typte', async () => {
  const antwoord = async (opties) => (await draai(SCRIPT, { formaat: null, ...opties })).antwoord
  expect(await antwoord({ server: offline, opdracht: 'Melk' })).toBe('Niet toegevoegd: Melk. Geen verbinding met Mijn huis. Probeer het nog eens.')
  expect(await antwoord({ server: huis({ bij: () => 401 }), opdracht: 'Melk' })).toMatch(/^Niet toegevoegd: Melk. Niet meer gekoppeld/)
  expect(await antwoord({ server: offline, opdracht: '' })).toBe('Niets toegevoegd: er stond geen taak.')
})

test('in een widget vraagt het script nooit iets', async () => {
  expect((await draai(SCRIPT, { formaat: 'large', parameters: { actie: 'toevoegen' }, server: huis() })).vensters).toEqual([])
})

const AFDRUK = { size: { width: 1170, height: 2532 } }
const doorzichtig = (formaat, plek) => [[null, 'Doorzichtige achtergrond'], [null, 'Kies schermafdruk'], [null, formaat], [null, plek]]

test.each([
  ['large', 'Groot', 'Bovenaan', [1024, 1073], [-73, -201]],
  ['large', 'Groot', 'Onderaan', [1024, 1073], [-73, -789]],
  ['medium', 'Middel', 'Onderaan', [1024, 485], [-73, -1377]],
  ['small', 'Klein', 'Rechtsonder', [485, 485], [-612, -1377]],
])('doorzichtig %s: %s, %s', async (formaat, naam, plek, [width, height], [x, y]) => {
  const { schijf, vensters } = await draai(SCRIPT, { formaat: null, server: huis(), foto: AFDRUK, invoer: doorzichtig(naam, plek) })
  expect(vensters.at(-1).titel).toBe('Klaar')
  const { widget } = await draai(SCRIPT, { formaat, server: huis(), schijf })
  expect([...schijf.values()].find((v) => v.uit).size).toEqual({ width, height })
  expect(widget.backgroundImage).toMatchObject({ scherp: false, uit: { beeld: AFDRUK, punt: { x, y } } })
  expect(widget.delen).toHaveLength(1)
  expect(widget.delen[0]).toMatchObject({ size: { width: width / 3 + 12, height: height / 3 + 12 }, rand: [20, 20, 18, 20], backgroundColor: { licht: '#fbf7f0/0.6', donker: '#251d18/0.6' } })
  expect(teksten(widget)).toEqual(await alles({ formaat }))
  // Op een onbekend scherm blijft hij gewoon
  expect((await draai(SCRIPT, { formaat, server: huis(), schijf, schermhoogte: 1334 })).widget.backgroundImage).toBeUndefined()
  // Een ander formaat blijft gewoon, en terugzetten kan
  expect((await draai(SCRIPT, { formaat: formaat === 'small' ? 'large' : 'small', server: huis(), schijf })).widget.backgroundImage).toBeUndefined()
  const terug = await draai(SCRIPT, { formaat: null, server: huis(), schijf, invoer: [[null, 'Gewone achtergrond']] })
  expect(terug.widget.backgroundImage).toBeUndefined()
})

test('doorzichtig: een andere foto of annuleren verandert niets', async () => {
  const begin = doorzichtig('Groot', 'Bovenaan')
  const anders = await draai(SCRIPT, { formaat: null, server: huis(), foto: { size: { width: 800, height: 600 } }, invoer: begin.slice(0, 2) })
  expect(anders.vensters.at(-1).titel).toBe('Dit lukt niet')
  const geenFoto = await draai(SCRIPT, { formaat: null, server: huis(), invoer: begin.slice(0, 2) })
  const gestopt = await draai(SCRIPT, { formaat: null, server: huis(), foto: AFDRUK, invoer: [...begin.slice(0, 2), [null, 'Annuleren']] })
  for (const uit of [anders, geenFoto, gestopt]) expect(uit.schijf.size).toBe(0)
})

test('zonder verbinding: de vorige stand, met de dagen van nu', async () => {
  const { schijf } = await draai(SCRIPT, { server: huis() })
  vi.setSystemTime(new Date(2026, 11, 31, 10))
  for (const server of [offline, async () => ({ status: 503, json: { detail: 'storing' } })]) {
    for (const formaat of ['small', 'medium', 'large']) {
      const regels = await alles({ server, schijf, formaat })
      expect(regels).toContain('Bellen')
      expect(regels.at(-1)).toBe('Geen verbinding, stand van 30 dec')
      if (formaat !== 'small') expect(regels).toContain('4 dagen te laat')
    }
  }
  expect((await alles({ server: offline })).at(-1)).toBe('Geen verbinding met Mijn huis.')
})

test('ingetrokken: geen oude taken meer, ook niet op de schijf', async () => {
  const { schijf } = await draai(SCRIPT, { server: huis() })
  expect((await alles({ server: async () => ({ status: 401, json: { detail: 'x' } }), schijf })).at(-1)).toMatch(/Niet meer gekoppeld/)
  expect(schijf.size).toBe(0)
})
