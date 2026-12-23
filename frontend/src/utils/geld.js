// Bedragen en looptijden voor vaste lasten.
// De backend bewaart bedragen in centen (14295 = € 142,95): met kommagetallen rekent een
// computer net niet exact (0,1 + 0,2 is daar 0,30000000000000004).

const EURO = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' })
const EURO_ROND = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

// Bedragen verbergen (het oogje bij Mijn financiën): als er iemand meekijkt. Alleen op de pagina's van
// Mijn financiën; wat een klus aan je huis kostte blijft gewoon staan. De keuze blijft op dit apparaat bewaard.
let verborgen = false
try {
  verborgen = localStorage.getItem('bedragen') === 'verborgen'
} catch {
  // geen opslag: gewoon tonen
}
export const isVerborgen = () => verborgen
export function zetVerborgen(aan) {
  verborgen = aan
  try {
    localStorage.setItem('bedragen', aan ? 'verborgen' : 'tonen')
  } catch {
    // dan geldt het tot je de app sluit
  }
}

// 14295 → "€ 142,95", -14295 → "− € 142,95" (een echt minteken, los van het bedrag).
// - rond: zonder centen (voor grote totalen)
// - plus: ook een + ervoor, voor een verschil ("+ € 120")
export function euro(centen, { rond = false, plus = false } = {}) {
  if (centen == null) return '–'
  if (verborgen && location.pathname.startsWith('/financien')) return '€ ••••'
  const bedrag = rond ? Math.round(centen / 100) : centen / 100
  const teken = bedrag < 0 ? '−\u00a0' : plus && bedrag > 0 ? '+\u00a0' : ''
  return teken + (rond ? EURO_ROND : EURO).format(Math.abs(bedrag))
}

// Voor een hoofdcijfer: zonder centen
export const heleEuros = (centen) => euro(centen, { rond: true })

// Een verschil als percentage, met hetzelfde teken als bij bedragen: 0,031 → "+ 3,1%"
export function procent(deel) {
  const getal = Math.abs(deel * 100).toLocaleString('nl-NL', { maximumFractionDigits: 1 })
  return `${deel < 0 ? '−' : '+'}\u00a0${getal}%`
}

// Wat je intypt → centen. "142,95", "142.95", "€ 1.234,50", "3.250", "15" → 14295, 14295, 123450, 325000, 1500.
// null als het geen bedrag is.
export function naarCenten(tekst) {
  let t = String(tekst ?? '').replace(/[€\s]/g, '')
  if (!t) return null
  // Komma én punt: de laatste is het decimaalteken ("1.234,50" of "1,234.50")
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '') // "3.250" is drieduizend: een bedrag heeft nooit drie cijfers achter de komma
  } else {
    t = t.replace(',', '.')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

// Ingevuld bedrag → centen, of een duidelijke fout
export function bedragUitForm(tekst, label) {
  if (!tekst.trim()) return null
  const centen = naarCenten(tekst)
  if (centen === null) throw new Error(`Vul bij "${label}" een geldig bedrag in, bijvoorbeeld 1.250,50`)
  return centen
}

// Centen → wat er in het invoerveld staat: 14295 → "142,95", 1500 → "15"
export function naarInvoer(centen) {
  if (centen == null) return ''
  return centen % 100 === 0 ? String(centen / 100) : (centen / 100).toFixed(2).replace('.', ',')
}

export const PER = {
  month: { label: 'per maand', kort: 'p/m', maanden: 1 },
  quarter: { label: 'per kwartaal', kort: 'p/kw', maanden: 3 },
  year: { label: 'per jaar', kort: 'p/j', maanden: 12 },
}

export const SOORTEN = {
  contract: { label: 'Contract', meervoud: 'Contracten' },
  insurance: { label: 'Verzekering', meervoud: 'Verzekeringen' },
  subscription: { label: 'Abonnement', meervoud: 'Abonnementen' },
}

const EENHEID = {
  days: ['dag', 'dagen'],
  weeks: ['week', 'weken'],
  months: ['maand', 'maanden'],
  years: ['jaar', 'jaar'],
}
// (3, 'months') → "3 maanden"
export function termijn(aantal, eenheid) {
  if (!aantal || !eenheid) return null
  return `${aantal} ${EENHEID[eenheid][aantal === 1 ? 0 : 1]}`
}

export function looptijdTekst(contract) {
  if (contract.renewal === 'monthly') return 'Doorlopend, per maand opzegbaar'
  if (contract.renewal === 'renews') return `Wordt stilzwijgend verlengd met ${termijn(contract.renewEvery, contract.renewUnit)}`
  return 'Stopt op de einddatum'
}

// Telt dit contract nu mee? Niet beëindigd, of opgezegd per een datum die nog moet komen
// (zelfde regel als lasten.loopt_nog in de backend).
export function loopt(contract) {
  return !contract.archivedAt || new Date(contract.archivedAt) > new Date()
}

// Opgezegd, maar het loopt nog tot een latere datum? → die datum, anders null
export function opgezegdPer(contract) {
  return contract.archivedAt && loopt(contract) ? contract.archivedAt : null
}

// Hoeveel dagen tot een datum (negatief = voorbij), op kalenderdagen
export function dagenTot(iso) {
  if (!iso) return null
  const nu = new Date()
  const vandaag = Date.UTC(nu.getFullYear(), nu.getMonth(), nu.getDate())
  const d = new Date(iso)
  return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - vandaag) / 86400000)
}

// Vraagt dit contract aandacht? Opzeggen binnen 60 dagen, of afgelopen (bij "stopt").
// → null | { toon: 'rood' | 'amber', tekst, datum }
export const AANDACHT_DAGEN = 60
export function aandacht(contract) {
  if (contract.archivedAt) return null
  const einde = dagenTot(contract.nextEnd)
  if (contract.renewal === 'ends' && einde != null && einde < 0) {
    return { toon: 'rood', tekst: 'Afgelopen', datum: contract.nextEnd }
  }
  const opzeg = dagenTot(contract.cancelBy)
  if (opzeg == null || opzeg < 0 || opzeg > AANDACHT_DAGEN) return null
  const tekst = opzeg === 0 ? 'Vandaag opzeggen' : opzeg === 1 ? 'Morgen opzeggen' : `Opzeggen binnen ${opzeg} dagen`
  return { toon: opzeg <= 14 ? 'rood' : 'amber', tekst, datum: contract.cancelBy }
}

// ---------- Per maand ----------
// Wat er per maand van een jaar afgaat. Per contract, per maand: liep het in die maand (al was
// het één dag), en welk bedrag gold toen (op de eerste, of op de startdag als het later in de
// maand begon)? Begonnen op 30 januari = januari telt mee; opgezegd per 1 januari = januari niet
// meer. Zelfde regel als kosten_in_jaar in backend/modules/lasten/regels.py (voor de belasting).
// - loopt vanaf de startdatum (of het eerste bedrag), tot het beëindigd is, of tot de
//   einddatum als het daar stopt
// - een bedrag per kwartaal of jaar gaat af in de maand waarin het betaald wordt: gerekend vanaf
//   de startmaand (of de maand van het eerste bedrag), elke 3 of 12 maanden
// Een later jaar is een verwachting met de bedragen die je nu kent.

const maandBegin = (jaar, maand) => Date.UTC(jaar, maand, 1)
const tijd = (iso) => (iso ? new Date(iso).getTime() : null)

export function groepVan(contract) {
  return contract.category || SOORTEN[contract.kind].meervoud
}

// → [{ maand: 0..11, totaal, posten: [{ contract, bedrag, per }] }] (posten: grootste eerst)
export function maandoverzicht(contracten, jaar) {
  const maanden = Array.from({ length: 12 }, (_, maand) => ({ maand, totaal: 0, posten: [] }))
  for (const contract of contracten) {
    const prijzen = [...contract.prices].sort((a, b) => tijd(a.since) - tijd(b.since))
    if (prijzen.length === 0) continue
    const begin = tijd(contract.startDate) ?? tijd(prijzen[0].since)
    const einde = tijd(contract.archivedAt) ?? (contract.renewal === 'ends' ? tijd(contract.endDate) : null)
    const start = new Date(begin)
    const startMaand = start.getUTCFullYear() * 12 + start.getUTCMonth()
    for (const m of maanden) {
      const eerste = maandBegin(jaar, m.maand)
      const volgende = maandBegin(jaar, m.maand + 1) // Date.UTC rekent maand 12 om naar januari erna
      if (begin >= volgende || (einde != null && einde <= eerste)) continue // liep deze maand geen dag
      const peil = Math.max(eerste, begin)
      const prijs = prijzen.filter((p) => tijd(p.since) <= peil).at(-1) ?? prijzen.find((p) => tijd(p.since) < volgende) ?? null
      if (!prijs) continue
      // Per kwartaal of jaar: alleen in de maanden waarin het afgaat
      const elke = PER[prijs.per].maanden
      if ((jaar * 12 + m.maand - startMaand) % elke !== 0) continue
      m.posten.push({ contract, bedrag: prijs.amount, per: prijs.per })
      m.totaal += prijs.amount
    }
  }
  for (const m of maanden) m.posten.sort((a, b) => b.bedrag - a.bedrag)
  return maanden
}

