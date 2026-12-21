import { box3Type, inkomenType, telt, zzpWinst } from './belasting'

// De invullijst: per onderdeel van de online aangifte welk bedrag waar komt, in de volgorde van de
// aangifte (gecontroleerd met de formulieren over 2025 en de toelichting over 2026 op belastingdienst.nl).
// Hulp bij overnemen, geen belastingadvies.
//
// invullijst(...) → [{ id, titel, uitleg?, groepen: [{ titel?, info?, vakken }] }]
// vak: { label, wat (naam bij kopiëren), klein?, centen | tekst, mist?: uitleg als hij nog leeg is, letOp?, postId?, rekeningId? }

// Heffingsvrij vermogen en drempel voor schulden (per persoon). Elk jaar in december een regel erbij.
const BOX3_GRENZEN = { 2026: { vrij: 5_935_700, drempel: 380_000 } }

const som = (lijst) => lijst.reduce((t, c) => t + c, 0)
const naam = (p) => p.counterparty || p.title

function bedragVak(post, label, centen, extra = {}) {
  return { label, wat: label, centen: centen ?? null, postId: post._id, ...(centen == null && { mist: 'Nog invullen' }), ...extra }
}

function loon(posten) {
  return posten.map((p) => ({
    titel: naam(p),
    vakken: [
      bedragVak(p, 'Loon', p.amount, { ...(p.amount == null && { mist: 'Van je jaaropgave' }) }),
      bedragVak(p, 'Ingehouden loonheffing', p.wage?.wageTax),
      // Loondienst heeft die altijd; bij een uitkering is er geen, dus daar telt leeg niet als ontbrekend
      { label: 'Arbeidskorting', wat: 'Arbeidskorting', centen: p.wage?.laborCredit ?? null, postId: p._id, ...(p.jobId && p.wage?.laborCredit == null && { mist: 'Nog invullen' }) },
    ],
  }))
}

function zzp(posten) {
  return posten.map((p) => {
    const winst = zzpWinst(p.business)
    const onderneming = p.business?.form === 'enterprise'
    return {
      titel: `${naam(p)}: ${onderneming ? 'winst uit onderneming' : 'overige werkzaamheden'}`,
      info: onderneming
        ? 'De aangifte vraagt ook je balans en rekent de ondernemersaftrek en MKB-winstvrijstelling zelf uit.'
        : 'Staat in de aangifte bij "inkomsten uit overig werk".',
      vakken: [
        bedragVak(p, onderneming ? 'Omzet' : 'Opbrengsten', p.business?.revenue),
        bedragVak(p, 'Kosten', p.business?.costs),
        ...(winst == null ? [] : [{ label: winst < 0 ? 'Verlies' : 'Resultaat', wat: 'Resultaat', klein: 'ter controle', centen: Math.abs(winst), postId: p._id }]),
      ],
    }
  })
}

const isWoz = (p) => /\bwoz\b/i.test(p.title)
const isHypotheek = (p) => /hypothe|rente/i.test(p.title)

function woning(posten, rekeningen, jaar) {
  const woz = posten.filter(isWoz)
  const hypotheek = posten.filter((p) => !isWoz(p) && isHypotheek(p))
  const rest = posten.filter((p) => !isWoz(p) && !isHypotheek(p))
  // De schuld op 31 december komt uit Vermogen
  const schulden = rekeningen.filter((r) => r.type === 'mortgage').map((r) => ({ r, stand: standEindJaar(r, jaar) })).filter(({ r, stand }) => stand || !r.closedAt)
  const vakken = [
    ...woz.map((p) => bedragVak(p, 'WOZ-waarde', p.amount, { klein: `peildatum 1 januari ${jaar - 1}` })),
    ...hypotheek.map((p) =>
      bedragVak(p, 'Betaalde hypotheekrente', p.amount, {
        klein: naam(p),
        ...(p.linked && !p.amountOverride && { letOp: 'Dit is alles wat je betaalde volgens Vaste lasten, dus ook aflossing. Vul de rente van de jaaropgave in.' }),
      }),
    ),
    ...schulden.map(({ r, stand }) => ({
      label: 'Hypotheekschuld', wat: 'Hypotheekschuld', klein: `${r.name}, 31 december ${jaar}`, centen: stand, rekeningId: r._id,
      ...(stand == null && { mist: 'Vul de stand in bij Vermogen' }),
    })),
    ...rest.map((p) => bedragVak(p, p.title, p.amount)),
  ]
  return vakken.length ? [{ vakken }] : []
}

// Stand op 31 december (of 1 januari erna) van een rekening buiten box 3; null = niet bekend
function standEindJaar(rekening, jaar) {
  const dagen = [`${jaar}-12-31`, `${jaar + 1}-01-01`]
  return rekening.balances.find((s) => dagen.includes(s.date.slice(0, 10)))?.amount ?? null
}

function lijfrente(posten) {
  // UPO en de berekening van je jaarruimte bewaar je als bewijs: daar hoort geen bedrag bij in de aangifte
  const premies = posten.filter((p) => !/\bupo\b|jaarruimte|factor a/i.test(p.title))
  if (!premies.length) return []
  return [{
    titel: 'Lijfrentepremie',
    info: 'Aftrekbaar tot je jaarruimte. Die reken je uit met het hulpmiddel van de Belastingdienst.',
    vakken: premies.map((p) => bedragVak(p, 'Betaalde premie', p.amount, { klein: naam(p) })),
  }]
}

function giften(posten) {
  const tellend = posten.filter((p) => p.gift?.anbi !== false)
  const gewoon = tellend.filter((p) => !p.periodic)
  const periodiek = tellend.filter((p) => p.periodic)
  const leeg = gewoon.find((p) => p.amount == null)
  return [
    gewoon.length > 0 && {
      titel: 'Gewone giften',
      info: 'Alleen aan een ANBI. De aangifte trekt de drempel er zelf af.',
      vakken: [{
        label: 'Totaal gegeven', wat: 'Gewone giften', klein: gewoon.length === 1 ? naam(gewoon[0]) : `${gewoon.length} giften`,
        centen: leeg ? null : som(gewoon.map((p) => p.amount)),
        ...(leeg && { mist: `Bedrag van ${naam(leeg)} ontbreekt`, postId: leeg._id }),
      }],
    },
    ...periodiek.map((p) => ({
      titel: `Periodieke gift: ${naam(p)}`,
      vakken: [
        bedragVak(p, 'Bedrag', p.amount),
        tekstVak(p, 'RSIN', p.gift?.rsin),
        tekstVak(p, 'Transactienummer', p.gift?.deedNumber),
      ],
    })),
  ].filter(Boolean)
}

const tekstVak = (post, label, tekst) => ({ label, wat: label, tekst: tekst || null, postId: post._id, ...(!tekst && { mist: 'Nog invullen' }) })

function zorg(posten) {
  if (!posten.length) return []
  return [{
    titel: 'Zorgkosten',
    info: 'Alleen kosten die je niet vergoed kreeg. Je eigen risico en zorgpremie tellen niet. De aangifte trekt de drempel er zelf af.',
    vakken: posten.map((p) => bedragVak(p, p.title, p.amount, { klein: p.counterparty })),
  }]
}

const BOX3_GROEPEN = [
  ['bankNl', 'Bank- en spaarrekeningen in Nederland'],
  ['bankBuiten', 'Bank- en spaarrekeningen in het buitenland'],
  ['investment', 'Aandelen, obligaties en andere beleggingen'],
  ['crypto', 'Cryptovaluta'],
  ['lent', 'Uitgeleend geld en andere vorderingen'],
  ['property', 'Tweede woning en andere onroerende zaken'],
  ['other', 'Overige bezittingen'],
  ['debt', 'Schulden'],
]

// In welk vak van box 3 een post hoort. Buitenlandse bank: het rekeningnummer begint met een ander land dan NL.
export function box3Vak(post, rekening) {
  const type = box3Type(post)
  if (type === 'bank') {
    const land = /^([A-Z]{2})\d{2}/i.exec((post.box3?.accountNumber ?? '').replace(/\s/g, ''))?.[1].toUpperCase()
    return land && land !== 'NL' ? 'bankBuiten' : 'bankNl'
  }
  if (type === 'other') return ['crypto', 'lent', 'property'].includes(rekening?.type) ? rekening.type : 'other'
  return type
}

function box3(posten, rekeningen, jaar) {
  const vanRekening = Object.fromEntries(rekeningen.map((r) => [r._id, r]))
  return BOX3_GROEPEN.map(([id, titel]) => ({
    titel,
    info: {
      property: `In Nederland vul je de WOZ-waarde met peildatum 1 januari ${jaar - 1} in.`,
      debt: 'Vul de hele schuld in: de aangifte trekt de drempel er zelf af. Je hypotheek hoort bij Woning.',
    }[id],
    vakken: posten.filter((p) => box3Vak(p, vanRekening[p.accountId]) === id).map((p) =>
      bedragVak(p, vanRekening[p.accountId]?.name ?? p.title, p.amount, {
        klein: [p.counterparty, p.box3?.accountNumber].filter(Boolean).join(' · ') || null,
      }),
    ),
  })).filter((g) => g.vakken.length > 0)
}

// Bezit min schulden boven de drempel op 1 januari, naast het heffingsvrij vermogen.
// null als er een stand ontbreekt of we de grenzen van dat jaar niet hebben.
export function box3Samen(posten, jaar) {
  const grens = BOX3_GRENZEN[jaar]
  const bank = posten.filter((p) => p.kind === 'bank' && telt(p))
  if (!grens || !bank.length || bank.some((p) => p.amount == null)) return null
  const schuld = som(bank.filter((p) => box3Type(p) === 'debt').map((p) => p.amount))
  const bezit = som(bank.filter((p) => box3Type(p) !== 'debt').map((p) => p.amount))
  const saldo = Math.max(bezit - Math.max(schuld - grens.drempel, 0), 0)
  return { saldo, vrij: grens.vrij, eronder: saldo <= grens.vrij }
}

function verrekenen(posten) {
  const totaal = (veld) => som(posten.map((p) => p.box3?.[veld] ?? 0))
  const vakken = [
    ['dividendTaxNl', 'Ingehouden dividendbelasting'],
    ['foreignTax', 'Buitenlandse bronbelasting'],
  ].map(([veld, label]) => ({ label, wat: label, centen: totaal(veld) })).filter((v) => v.centen > 0)
  return vakken.length ? [{ vakken }] : []
}

// Alleen nodig als je je werkelijke rendement wilt opgeven: wat er is ingevuld, zonder "ontbreekt"
function werkelijk(posten) {
  return posten.map((p) => {
    const b = p.box3 ?? {}
    const schuld = box3Type(p) === 'debt'
    return {
      titel: p.title,
      vakken: [
        [schuld ? 'Betaalde rente' : 'Ontvangen rente', b.interest],
        ['Ontvangen dividend', b.dividends],
        ['Stand op 31 december', b.endValue],
        ['Stortingen', b.deposits],
        ['Opnames', b.withdrawals],
      ].filter(([, centen]) => centen != null).map(([label, centen]) => ({ label, wat: label, centen, postId: p._id })),
    }
  }).filter((g) => g.vakken.length > 0)
}

export function invullijst({ posten, rekeningen = [], jaar }) {
  const mee = posten.filter(telt)
  const van = (kind) => mee.filter((p) => p.kind === kind)
  const inkomen = van('income')
  const bank = van('bank')
  return [
    {
      id: 'inkomen',
      titel: 'Inkomen',
      uitleg: 'Je loon staat meestal al ingevuld. Vergelijk het met deze bedragen.',
      groepen: [...loon(inkomen.filter((p) => inkomenType(p) !== 'business')), ...zzp(inkomen.filter((p) => inkomenType(p) === 'business'))],
    },
    { id: 'woning', titel: 'Woning', groepen: woning(van('home'), rekeningen, jaar) },
    { id: 'aftrek', titel: 'Aftrekposten', groepen: [...lijfrente(van('pension')), ...giften(van('gift')), ...zorg(van('care'))] },
    { id: 'box3', titel: 'Box 3', uitleg: `Steeds de stand op 1 januari ${jaar}.`, groepen: box3(bank, rekeningen, jaar) },
    { id: 'verrekenen', titel: 'Al betaalde belasting', uitleg: 'Wordt verrekend met wat je moet betalen.', groepen: verrekenen(bank) },
    { id: 'overig', titel: 'Overig', groepen: van('other').length ? [{ vakken: van('other').map((p) => bedragVak(p, p.title, p.amount, { mist: undefined })) }] : [] },
    { id: 'werkelijk', titel: 'Werkelijk rendement', extra: true, groepen: werkelijk(bank) },
  ].filter((s) => s.groepen.length > 0)
}

// Hoeveel vakken er klaar zijn om over te nemen → { klaar, totaal, mist: [vak] }
export function voortgang(secties) {
  const vakken = secties.filter((s) => !s.extra).flatMap((s) => s.groepen.flatMap((g) => g.vakken))
  const mist = vakken.filter((v) => v.mist)
  return { klaar: vakken.length - mist.length, totaal: vakken.length, mist }
}
