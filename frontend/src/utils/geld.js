// Bedragen en looptijden voor vaste lasten.
// De backend bewaart bedragen in centen (14295 = € 142,95): met kommagetallen rekent een
// computer net niet exact (0,1 + 0,2 is daar 0,30000000000000004).

const EURO = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' })
const EURO_ROND = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

// 14295 → "€ 142,95". rond: zonder centen (voor grote totalen)
export function euro(centen, { rond = false } = {}) {
  if (centen == null) return '–'
  return (rond ? EURO_ROND : EURO).format(centen / 100)
}

// Wat je intypt → centen. "142,95", "142.95", "€ 1.234,50", "15" → 14295, 14295, 123450, 1500.
// null als het geen bedrag is.
export function naarCenten(tekst) {
  let t = String(tekst ?? '').replace(/[€\s]/g, '')
  if (!t) return null
  // Komma én punt: de laatste is het decimaalteken ("1.234,50" of "1,234.50")
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  } else {
    t = t.replace(',', '.')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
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

// Suggesties bij het invullen; je kunt ook zelf iets typen
export const CATEGORIEEN = ['Wonen', 'Energie', 'Water', 'Internet & telefoon', 'Verzekeringen', 'Zorg', 'Vervoer', 'Abonnementen', 'Overig']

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

// ---------- Jaaroverzicht ----------
// Wat je per jaar kwijt bent (of verwacht kwijt te zijn), per categorie.
// Per contract, per maand: liep het in die maand (al was het één dag), en welk bedrag gold toen
// (op de eerste, of op de startdag als het later in de maand begon)? Begonnen op 30 januari =
// januari telt mee; opgezegd per 1 januari = januari niet meer. Zelfde regel als
// kosten_in_jaar in backend/lasten.py (voor de belasting).
// - loopt vanaf de startdatum (of het eerste bedrag), tot het beëindigd is, of tot de
//   einddatum als het daar stopt
// - een bedrag per kwartaal of jaar telt als een twaalfde/derde deel per maand
// Volgend jaar is een verwachting met de bedragen die je nu kent.

const maandBegin = (jaar, maand) => Date.UTC(jaar, maand, 1)
const tijd = (iso) => (iso ? new Date(iso).getTime() : null)

export function groepVan(contract) {
  return contract.category || SOORTEN[contract.kind].meervoud
}

function kostenInJaar(contract, jaar) {
  const prijzen = [...contract.prices].sort((a, b) => tijd(a.since) - tijd(b.since))
  if (prijzen.length === 0) return 0
  const begin = tijd(contract.startDate) ?? tijd(prijzen[0].since)
  const einde = tijd(contract.archivedAt) ?? (contract.renewal === 'ends' ? tijd(contract.endDate) : null)
  let totaal = 0
  for (let maand = 0; maand < 12; maand++) {
    const eerste = maandBegin(jaar, maand)
    const volgende = maandBegin(jaar, maand + 1) // Date.UTC rekent maand 12 om naar januari erna
    if (begin >= volgende || (einde != null && einde <= eerste)) continue // liep deze maand geen dag
    const peil = Math.max(eerste, begin)
    const prijs = prijzen.filter((p) => tijd(p.since) <= peil).at(-1) ?? prijzen.find((p) => tijd(p.since) < volgende) ?? null
    if (prijs) totaal += prijs.amount / PER[prijs.per].maanden
  }
  return Math.round(totaal)
}

// → { jaren: [2025, 2026, 2027], groepen: [{ titel, perJaar: { 2025: centen, ... } }], totaal: { 2025: centen } }
export function jaaroverzicht(contracten, jaren) {
  const groepen = {}
  const totaal = Object.fromEntries(jaren.map((j) => [j, 0]))
  for (const c of contracten) {
    const titel = groepVan(c)
    const groep = (groepen[titel] ??= { titel, perJaar: Object.fromEntries(jaren.map((j) => [j, 0])) })
    for (const j of jaren) {
      const kosten = kostenInJaar(c, j)
      groep.perJaar[j] += kosten
      totaal[j] += kosten
    }
  }
  const huidig = new Date().getFullYear()
  return {
    jaren,
    groepen: Object.values(groepen)
      .filter((g) => jaren.some((j) => g.perJaar[j] > 0))
      .sort((a, b) => (b.perJaar[huidig] ?? 0) - (a.perJaar[huidig] ?? 0)),
    totaal,
  }
}
