import { expect, test } from 'vitest'
import { backupNaam, grootte, isHeleZip } from './backup'

const EIND = [0x50, 0x4b, 5, 6, ...new Array(18).fill(0)]

test('een hele zip eindigt met de inhoudsopgave', async () => {
  expect(await isHeleZip(new Blob([new Uint8Array([1, 2, 3, ...EIND])]))).toBe(true)
})

test('een afgebroken zip wordt herkend', async () => {
  expect(await isHeleZip(new Blob([new Uint8Array([1, 2, 3, ...EIND.slice(0, 20)])]))).toBe(false)
  expect(await isHeleZip(new Blob([]))).toBe(false)
})

test('naam en grootte', () => {
  expect(backupNaam('2026-12-23')).toBe('mijn-huis-2026-12-23.zip')
  expect(grootte(20_000)).toBe('minder dan 0,1 MB')
  expect(grootte(1_234_567)).toBe('1,2 MB')
  expect(grootte(48_600_000)).toBe('49 MB')
})
