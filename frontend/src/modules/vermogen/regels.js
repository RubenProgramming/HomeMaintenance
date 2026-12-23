import { naarInputDatum } from '../../utils/datum'
import { naarCenten } from '../../utils/geld'

// Soorten rekeningen bij Vermogen. De backend (vermogen.py) weet welke in box 3 horen.
// van: hoe je de bank of geldverstrekker noemt; einde: wat er gebeurt als je hem niet meer hebt
export const REKENING_SOORTEN = {
  payment: { label: 'Betaalrekening', groep: 'bank', van: 'Bank', einde: 'Opgeheven op', box3: true },
  savings: { label: 'Spaarrekening', groep: 'bank', van: 'Bank', einde: 'Opgeheven op', box3: true },
  investment: { label: 'Beleggingen', groep: 'beleggingen', van: 'Broker of bank', einde: 'Opgeheven op', box3: true, uitleg: 'Aandelen, fondsen en ETF’s, met de waarde van alles bij elkaar.' },
  crypto: { label: 'Crypto', groep: 'bezit', van: 'Waar', einde: 'Verkocht op', box3: true },
  lent: { label: 'Uitgeleend geld', groep: 'bezit', van: 'Aan wie', einde: 'Terugbetaald op', box3: true, uitleg: 'Wat je nog terugkrijgt van iemand.' },
  property: { label: 'Tweede woning', groep: 'bezit', van: 'Waar', einde: 'Verkocht op', box3: true, uitleg: 'Een vakantiehuis of een woning die je verhuurt. Voor de aangifte telt in Nederland de WOZ-waarde.' },
  other: { label: 'Ander bezit', groep: 'bezit', van: 'Waar', einde: 'Verkocht op', box3: true },
  debt: { label: 'Schuld', groep: 'schulden', van: 'Bij wie', einde: 'Afgelost op', box3: true, uitleg: 'Bijvoorbeeld een studieschuld of lening. Je hypotheek heeft een eigen soort.' },
  home: { label: 'Eigen woning', groep: 'huis', van: null, einde: 'Verkocht op', box3: false, uitleg: 'Het huis waar je woont. Telt mee in je vermogen, maar hoort niet in box 3. Gebruik bijvoorbeeld de WOZ-waarde.' },
  mortgage: { label: 'Hypotheek', groep: 'schulden', van: 'Geldverstrekker', einde: 'Afgelost op', box3: false, uitleg: 'De hypotheek van je eigen woning: wat er nog open staat. Hoort niet in box 3.' },
  pension: { label: 'Lijfrente of pensioen', groep: 'pensioen', van: 'Bank of verzekeraar', einde: 'Gestopt op', box3: false, uitleg: 'Een lijfrenterekening of pensioenbelegging. Telt mee in je vermogen, maar hoort niet in box 3.' },
}

export const GROEPEN = [
  ['bank', 'Rekeningen'],
  ['beleggingen', 'Beleggingen'],
  ['pensioen', 'Lijfrente en pensioen'],
  ['huis', 'Eigen woning'],
  ['bezit', 'Ander bezit'],
  ['schulden', 'Schulden'],
]

export const isSchuld = (rekening) => rekening.type === 'debt' || rekening.type === 'mortgage'

// Wat een rekening nu bijdraagt aan je vermogen (schuld negatief); null = stand onbekend
export function bijdrage(rekening) {
  if (!rekening.current) return null
  return isSchuld(rekening) ? -rekening.current.amount : rekening.current.amount
}

export const isDicht = (rekening, nu = new Date()) => Boolean(rekening.closedAt) && new Date(rekening.closedAt) <= nu

// Lopende rekeningen per groep, met het totaal → [{ id, label, rekeningen, totaal }]
export function vermogenGroepen(rekeningen, nu = new Date()) {
  const lopend = rekeningen.filter((r) => !isDicht(r, nu))
  return GROEPEN.map(([id, label]) => {
    const van = lopend.filter((r) => REKENING_SOORTEN[r.type].groep === id)
    const bekend = van.map(bijdrage).filter((b) => b !== null)
    return { id, label, rekeningen: van, totaal: bekend.length ? bekend.reduce((t, b) => t + b, 0) : null }
  }).filter((g) => g.rekeningen.length > 0)
}

// Rekeningen waarvan de stand meer dan een half jaar oud is: die laten het totaal actueler lijken
// dan het is. Oudste eerst.
export function oudeStanden(rekeningen, nu = new Date()) {
  const grens = new Date(nu)
  grens.setMonth(grens.getMonth() - 6)
  return rekeningen
    .filter((r) => !isDicht(r, nu) && r.current && new Date(r.current.date) < grens)
    .sort((a, b) => new Date(a.current.date) - new Date(b.current.date))
}

// Verschil tussen nu en 1 januari. null als er dan of nu een stand ontbreekt: dan zou het
// verschil komen doordat je iets nog niet had ingevuld, niet doordat je vermogen veranderde.
export function verschilDitJaar({ now, history }) {
  const [begin] = history
  if (!begin || begin.date.slice(0, 4) !== now.date.slice(0, 4)) return null
  if (begin.missing.length || now.missing.length) return null
  return now.total - begin.total
}

// Ingevuld bedrag → centen, of een duidelijke fout
export function bedragUitForm(tekst, label) {
  if (!tekst.trim()) return null
  const centen = naarCenten(tekst)
  if (centen === null) throw new Error(`Vul bij "${label}" een geldig bedrag in, bijvoorbeeld 1.250,50`)
  return centen
}

// "1 jan 2026" gaat bij box 3 via Aangifte; de rest zijn tussentijdse standen (nieuwste eerst)
export const nieuwsteEerst = (standen) => [...standen].sort((a, b) => (naarInputDatum(a.date) < naarInputDatum(b.date) ? 1 : -1))
