import { expect, test } from 'vitest'
import { foutTekst, leesStoring, volgStoring, zetStoring } from './verbinding'

test('een zin van de backend blijft staan', () => {
  expect(foutTekst(409, 'Rekening bestaat al')).toBe('Rekening bestaat al')
})

test('afgekeurde velden: alleen onze eigen zinnen, nooit de Engelse', () => {
  expect(foutTekst(422, [{ loc: ['body', 'amount'], msg: 'Value error, Vul een bedrag in' }])).toBe('Vul een bedrag in')
  expect(foutTekst(422, [{ loc: ['body', 'amount'], msg: 'Input should be a valid integer' }])).toMatch(/goed ingevuld/)
})

test('zonder uitleg van de backend toch een begrijpelijke zin', () => {
  expect(foutTekst(500)).toMatch(/storing/)
  expect(foutTekst(404, 'Not Found')).toBe('Dit bestaat niet meer.')
  expect(foutTekst(400)).toMatch(/400/)
})

test('een storing wordt één keer gemeld en weer weggehaald', () => {
  let keren = 0
  const stop = volgStoring(() => keren++)
  zetStoring('weg')
  zetStoring('weg')
  expect([leesStoring(), keren]).toEqual(['weg', 1])
  zetStoring(null)
  expect([leesStoring(), keren]).toEqual([null, 2])
  stop()
})
