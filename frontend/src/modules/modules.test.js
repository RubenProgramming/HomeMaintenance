import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// Bewaakt de afspraken uit docs/modules.md, zoals backend/tests/test_modules.py dat voor de backend doet

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const mappen = readdirSync(join(SRC, 'modules'), { withFileTypes: true }).filter((m) => m.isDirectory()).map((m) => m.name)
const alles = readdirSync(SRC, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.jsx?$/.test(f))

// Wat een bestand gebruikt, als pad vanaf src/
const gebruikt = (bestand) =>
  [...readFileSync(join(SRC, bestand), 'utf8').matchAll(/(?:from|import|import\()\s*'(\.[^']+)'/g)]
    .map((m) => relative(SRC, resolve(SRC, dirname(bestand), m[1])).replaceAll('\\', '/'))

test('elke map is een module en staat in de lijst', () => {
  const lijst = gebruikt('modules/index.js').filter((p) => p.endsWith('/module')).map((p) => p.split('/')[1])
  expect(lijst.sort()).toEqual(mappen.sort())
})

test('de gedeelde bouwstenen weten niets van modules', () => {
  const fout = alles
    .filter((f) => /^(ui|hooks|utils)\//.test(f) || f === 'api.js')
    .flatMap((f) => gebruikt(f).filter((p) => p.startsWith('modules/')).map((p) => `${f} gebruikt ${p}`))
  expect(fout).toEqual([])
})

// Welke module iets uit een andere mag gebruiken. Maak deze lijst liever korter dan langer.
const TOEGESTAAN = {
  aangifte: ['vermogen'], // Invullijst: de standen voor box 3
  inkomen: ['aangifte'], // ZZP: de soorten onderneming
  lasten: ['aangifte', 'vermogen'], // contract: giften, en van welke rekening het gaat
  vermogen: ['aangifte'], // rekening: de post in box 3
}

test('een module gebruikt alleen wat afgesproken is van een andere', () => {
  const over = {}
  for (const f of alles.filter((f) => f.startsWith('modules/') && f.split('/').length > 2)) {
    const van = f.split('/')[1]
    for (const p of gebruikt(f)) {
      const naar = p.startsWith('modules/') && p.split('/').length > 2 && p.split('/')[1]
      if (naar && naar !== van) (over[van] ??= new Set()).add(naar)
    }
  }
  expect(Object.fromEntries(Object.entries(over).map(([van, naar]) => [van, [...naar].sort()]))).toEqual(TOEGESTAAN)
})
