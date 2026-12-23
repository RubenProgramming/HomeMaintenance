import { describe, expect, it } from 'vitest'
import { opsomming, vanWie } from './huishouden'

const anna = { _id: 'a', name: 'Anna', email: 'anna@example.com', me: true }
const bram = { _id: 'b', name: null, email: 'bram@example.com', me: false }

describe('vanWie', () => {
  it('zegt niets als je alleen woont of het nog niet weet', () => {
    for (const huis of [null, { members: [anna] }]) {
      expect(vanWie({ ownerId: 'a', shared: true }, huis)).toMatchObject({ samen: false, vanMij: true, label: null, tekst: null })
    }
  })
  it('van jezelf: gedeeld of privé', () => {
    const huis = { members: [anna, bram] }
    expect(vanWie({ ownerId: 'a', shared: true }, huis)).toMatchObject({ vanMij: true, label: 'Gedeeld', tekst: 'Met bram@example.com' })
    expect(vanWie({ ownerId: 'a', shared: false }, huis)).toMatchObject({ vanMij: true, label: null, tekst: 'Nee, alleen jij ziet dit' })
  })
  it('van een ander', () => {
    expect(vanWie({ ownerId: 'b', shared: true }, { members: [anna, bram] })).toMatchObject({ vanMij: false, label: 'Van bram@example.com' })
  })
})

it('somt namen op', () => {
  expect([[], ['A'], ['A', 'B'], ['A', 'B', 'C']].map(opsomming)).toEqual(['', 'A', 'A en B', 'A, B en C'])
})
