import { naarInputDatum, vanInputDatum } from '../../utils/datum'
import { euro, naarCenten, naarInvoer } from '../../utils/geld'

// Loondienst: contracten per ingangsdatum. Het rekenwerk (jaarloon, vakantiegeld, netto) doet de
// backend (inkomen.py); hier alleen het formulier en de teksten.

export const LOON_PER = {
  month: { label: 'per maand' },
  '4weeks': { label: 'per 4 weken' },
}

export const MAANDEN = [
  'januari', 'februari', 'maart', 'april', 'mei', 'juni',
  'juli', 'augustus', 'september', 'oktober', 'november', 'december',
]

export const loonTekst = (contract) => `${euro(contract.salary)} ${LOON_PER[contract.per].label}`

// "8", "8,33", "8.33 %" → getal; null als het geen percentage van 0 t/m 100 is. Leeg = 0.
export function naarProcent(tekst) {
  const t = String(tekst ?? '').replace(/[%\s]/g, '').replace(',', '.')
  if (!t) return 0
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  return Number(t) <= 100 ? Number(t) : null
}
const procentInvoer = (getal) => (getal ? String(getal).replace('.', ',') : '')

// Contract (of null) → formuliervelden
export function contractNaarForm(contract) {
  return {
    since: naarInputDatum(contract?.since),
    until: naarInputDatum(contract?.until),
    salary: naarInvoer(contract?.salary),
    per: contract?.per ?? 'month',
    hours: contract?.hours ? String(contract.hours).replace('.', ',') : '',
    holidayPct: contract ? procentInvoer(contract.holidayPct) || '0' : '8',
    holidayMonth: contract ? String(contract.holidayMonth ?? '') : '5',
    yearEndPct: procentInvoer(contract?.yearEndPct),
    pension: contract?.pension ? naarInvoer(contract.pension) : '',
  }
}

// Wat Claude uit het contract las over het formulier heen; wat er niet in staat, blijft zoals het was
export function vulAan(form, gelezen) {
  const uit = { ...form }
  for (const veld of ['since', 'until', 'startDate']) if (gelezen[veld]) uit[veld] = naarInputDatum(gelezen[veld])
  for (const veld of ['salary', 'pension']) if (gelezen[veld] != null) uit[veld] = naarInvoer(gelezen[veld])
  for (const veld of ['holidayPct', 'yearEndPct', 'hours']) if (gelezen[veld] != null) uit[veld] = String(gelezen[veld]).replace('.', ',')
  // De periode hoort bij het gelezen loon
  if (gelezen.salary != null) uit.per = gelezen.per
  if (gelezen.holidayMonthly) uit.holidayMonth = ''
  else if (gelezen.holidayMonth) uit.holidayMonth = String(gelezen.holidayMonth)
  for (const veld of ['employer', 'notes']) if (gelezen[veld] && !form[veld]) uit[veld] = gelezen[veld]
  return uit
}

// Formuliervelden → contract om op te slaan. Gooit een fout met een leesbare melding.
export function contractUitForm(form) {
  const salary = naarCenten(form.salary)
  if (salary == null) throw new Error('Vul je bruto loon in, bijvoorbeeld 3.250.')
  const pension = form.pension.trim() ? naarCenten(form.pension) : 0
  if (pension == null) throw new Error('Vul bij de pensioenpremie een geldig bedrag in.')
  const holidayPct = naarProcent(form.holidayPct)
  const yearEndPct = naarProcent(form.yearEndPct)
  if (holidayPct == null || yearEndPct == null) throw new Error('Vul een percentage tussen 0 en 100 in.')
  const uren = form.hours.trim() ? Number(form.hours.replace(',', '.')) : null
  if (uren != null && !(uren > 0 && uren <= 80)) throw new Error('Vul bij de uren een getal tot 80 in.')
  if (form.until && form.until < form.since) throw new Error('De einddatum ligt vóór de ingangsdatum.')
  return {
    since: vanInputDatum(form.since),
    until: vanInputDatum(form.until),
    salary,
    per: form.per,
    hours: uren,
    holidayPct,
    holidayMonth: form.holidayMonth ? Number(form.holidayMonth) : null,
    yearEndPct,
    pension,
  }
}

// In welke maand(en) iets betaald wordt: "in mei", "in mei en augustus", "elke maand"
export function betaaldIn(maanden, soort) {
  const namen = maanden.filter((m) => m[soort] > 0).map((m) => MAANDEN[m.month - 1])
  if (namen.length === 0) return null
  if (namen.length > 3) return 'elke maand'
  return `in ${namen.length > 1 ? `${namen.slice(0, -1).join(', ')} en ` : ''}${namen.at(-1)}`
}

// ---------- Eigen onderneming (ZZP) ----------

export const bedragInJaar = (boeking, jaar) => Number(boeking.date.slice(0, 4)) === jaar

// Jaren om uit te kiezen: dit jaar en vorig jaar, en elk jaar waarin iets staat (nieuwste eerst)
export function zzpJaren(bedrijf, ditJaar) {
  const jaren = new Set([ditJaar, ditJaar - 1, ...bedrijf.entries.map((b) => Number(b.date.slice(0, 4)))])
  return [...jaren].sort((a, b) => b - a)
}

// Winst van alle ondernemingen samen (verlies telt af); null als er dat jaar niets in staat
export function zzpWinstSamen(bedrijven) {
  const actief = bedrijven.filter((b) => b.year.count > 0)
  return actief.length ? actief.reduce((t, b) => t + b.year.profit, 0) : null
}
