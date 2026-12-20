import { naarInputDatum, vanInputDatum } from './datum'
import { ArrowTrendingUpIcon, BriefcaseIcon, BuildingLibraryIcon, FolderIcon, GiftIcon, HeartIcon, HomeIcon } from '@heroicons/react/24/outline'

// Soorten posten voor de aangifte. De soort bepaalt de groep, een paar voorbeelden en of
// hij standaard elk jaar terugkomt. "Overig" is voor alles wat je nu nog niet kunt voorzien.
// (Dit is hulp bij verzamelen, geen belastingadvies: wat aftrekbaar is staat bij de Belastingdienst.)
export const BELASTING_SOORTEN = {
  income: {
    label: 'Inkomen',
    icoon: BriefcaseIcon,
    hint: 'De jaaropgave van je werkgever of uitkering, en de cijfers van je eigen onderneming (ZZP).',
    voorbeelden: ['Jaaropgave werkgever', 'Jaaropgave uitkering', 'Eigen onderneming'],
    terugkerend: true,
  },
  pension: {
    label: 'Pensioen & lijfrente',
    icoon: ArrowTrendingUpIcon,
    hint: 'Jaaropgave van je lijfrente of pensioenbelegging, en je UPO voor de jaarruimte.',
    voorbeelden: ['Jaaropgave lijfrente', 'UPO pensioenfonds', 'Berekening jaarruimte'],
    terugkerend: true,
  },
  gift: {
    label: 'Giften',
    icoon: GiftIcon,
    hint: 'Een betaalbewijs of bevestiging per gift. Alleen giften aan een ANBI tellen mee; bij een periodieke gift ook de overeenkomst.',
    voorbeelden: ['Gift', 'Periodieke gift'],
    terugkerend: false,
  },
  care: {
    label: 'Zorgkosten',
    icoon: HeartIcon,
    hint: 'Rekeningen en betaalbewijzen van zorgkosten die je zelf betaalde en niet vergoed kreeg.',
    voorbeelden: ['Rekening tandarts', 'Hulpmiddel', 'Reiskosten ziekenbezoek'],
    terugkerend: false,
  },
  home: {
    label: 'Woning',
    icoon: HomeIcon,
    hint: 'Jaaropgave van de hypotheek en de WOZ-beschikking.',
    voorbeelden: ['Jaaropgave hypotheek', 'WOZ-beschikking'],
    terugkerend: true,
  },
  bank: {
    label: 'Bezit & schulden',
    icoon: BuildingLibraryIcon,
    hint: 'Per rekening, portefeuille of schuld de stand op 1 januari (box 3), met het jaaroverzicht als bewijs.',
    voorbeelden: ['Jaaroverzicht betaalrekening', 'Jaaroverzicht spaarrekening', 'Jaaroverzicht beleggingen', 'Studieschuld DUO'],
    terugkerend: true,
  },
  other: {
    label: 'Overig',
    icoon: FolderIcon,
    hint: 'Alles wat je verder nodig hebt voor de aangifte.',
    voorbeelden: [],
    terugkerend: false,
  },
}

// Bezit & schulden (box 3): het type bepaalt welke cijfers de aangifte vraagt.
// Het bedrag van de post is altijd de stand op 1 januari; een schuld telt af.
export const BOX3_TYPES = {
  bank: { label: 'Bankrekening', meervoud: 'Bankrekeningen', van: 'Bank', bedrag: 'Saldo op 1 januari', eind: 'Saldo op 31 december' },
  investment: { label: 'Beleggingen', meervoud: 'Beleggingen', van: 'Broker of bank', bedrag: 'Waarde op 1 januari', eind: 'Waarde op 31 december' },
  debt: { label: 'Schuld', meervoud: 'Schulden', van: 'Bij wie', bedrag: 'Stand op 1 januari', eind: 'Stand op 31 december' },
}

// Extra cijfers per type. aangifte = vraagt de aangifte zelf; anders alleen nodig als je
// je werkelijke rendement wilt aantonen (tegenbewijs, als dat lager was dan het forfait).
export const BOX3_VELDEN = [
  { veld: 'dividendTaxNl', label: 'Ingehouden dividendbelasting', types: ['investment'], aangifte: true, hint: 'Nederlandse; wordt verrekend met je belasting' },
  { veld: 'foreignTax', label: 'Buitenlandse bronbelasting', types: ['investment'], aangifte: true, hint: 'Op buitenlands dividend, als die apart op het overzicht staat' },
  { veld: 'endValue', label: (type) => BOX3_TYPES[type].eind, types: ['bank', 'investment', 'debt'] },
  { veld: 'dividends', label: 'Ontvangen dividend', types: ['investment'] },
  { veld: 'interest', label: (type) => (type === 'debt' ? 'Betaalde rente' : 'Ontvangen rente'), types: ['bank', 'investment', 'debt'] },
  { veld: 'deposits', label: 'Stortingen', types: ['bank', 'investment'] },
  { veld: 'withdrawals', label: 'Opnames', types: ['bank', 'investment'] },
]
// Inkomen (box 1): loon of uitkering, of een eigen onderneming. Bij loon is het bedrag van de post
// het fiscaal loon van de jaaropgave, bij een onderneming de winst (omzet min kosten, zonder btw).
export const INKOMEN_TYPES = {
  salary: { label: 'Loon of uitkering', meervoud: 'Loon en uitkeringen', van: 'Werkgever of instantie' },
  business: { label: 'Eigen onderneming (ZZP)', meervoud: 'Eigen onderneming', van: 'Bedrijfsnaam' },
}
export const inkomenType = (post) => post.income ?? 'salary'
export const ZZP_VORM = {
  other: { label: 'Overige werkzaamheden', hint: 'Een bijverdienste: weinig uren of omzet. Je trekt je kosten af, maar krijgt geen ondernemersaftrek.' },
  enterprise: { label: 'Onderneming', hint: 'Je bent ondernemer voor de Belastingdienst: dan geldt de MKB-winstvrijstelling, en vraagt de aangifte ook een balans.' },
}
// Welke stukken je bij een onderneming bewaart (de btw-aangiftes niet met de KOR, de balans alleen als onderneming)
const ZZP_STUKKEN = {
  results: 'Resultatenrekening (winst en verlies)',
  balance: 'Balans',
  vat1: 'Btw-aangifte 1e kwartaal',
  vat2: 'Btw-aangifte 2e kwartaal',
  vat3: 'Btw-aangifte 3e kwartaal',
  vat4: 'Btw-aangifte 4e kwartaal',
}
export function zzpStukken({ form, kor }) {
  return Object.entries(ZZP_STUKKEN)
    .filter(([id]) => (id !== 'balance' || form === 'enterprise') && (!id.startsWith('vat') || !kor))
    .map(([id, label]) => ({ id, label }))
}
// Winst = omzet − kosten (kan negatief zijn: verlies). null zolang een van beide leeg is.
export function zzpWinst(business) {
  if (business?.revenue == null || business?.costs == null) return null
  return business.revenue - business.costs
}
const isZzp = (post) => post.kind === 'income' && inkomenType(post) === 'business'

export const box3Label = (v, type) => (typeof v.label === 'function' ? v.label(type) : v.label)
export const box3Type = (post) => post.asset ?? 'bank'
const isSchuld = (post) => post.kind === 'bank' && box3Type(post) === 'debt'
// Bedrag zoals het optelt: een schuld negatief, een onderneming met verlies ook
export function metTeken(post) {
  if (isSchuld(post)) return -(post.amount ?? 0)
  if (isZzp(post)) return zzpWinst(post.business) ?? post.amount ?? 0
  return post.amount ?? 0
}

// Formuliervelden voor een gift (PostSheet en ContractSheet, zie ui/GiftVelden.jsx)
// gift (zoals opgeslagen) + periodiek → formuliervelden
export function giftNaarForm(gift, periodic) {
  return {
    anbi: gift?.anbi ?? true,
    rsin: gift?.rsin ?? '',
    periodic: Boolean(periodic),
    deed: gift?.deed ?? 'private',
    deedNumber: gift?.deedNumber ?? '',
    deedStart: naarInputDatum(gift?.deedStart),
    deedYears: String(gift?.deedYears ?? 5),
  }
}

// formuliervelden → gift om op te slaan (de akte alleen bij een periodieke gift)
export function giftUitForm(f) {
  return {
    anbi: f.anbi,
    rsin: f.rsin.trim() || null,
    ...(f.periodic && {
      deed: f.deed,
      deedNumber: f.deedNumber.trim() || null,
      deedStart: f.deedStart ? vanInputDatum(f.deedStart) : null,
      deedYears: Number(f.deedYears) || null,
    }),
  }
}

export const AKTE = { notarial: 'Notariële akte', private: 'Onderhandse overeenkomst' }

export const STATUS = {
  expected: 'Verwacht',
  received: 'Binnen',
  skipped: 'Dit jaar niet nodig',
}

// Welk jaar je ziet als je de tab opent: tot en met juni het jaar van de aangifte die je
// nu doet (vorig jaar), daarna het lopende jaar (waarin je giften en zorgkosten verzamelt).
export function standaardJaar(nu = new Date()) {
  return nu.getMonth() < 6 ? nu.getFullYear() - 1 : nu.getFullYear()
}

// Wat telt: alles behalve "dit jaar niet nodig"
export const telt = (post) => post.status !== 'skipped'

// De onderdelen van de aangifte, elk een tab op de Belasting-pagina. Overig alleen als er iets in staat.
export const AANGIFTE_DELEN = [
  { id: 'inkomen', label: 'Inkomen', soorten: ['income'], leeg: 'De jaaropgave van je werkgever of uitkering, en de cijfers van je eigen onderneming.' },
  { id: 'aftrek', label: 'Aftrekposten', soorten: ['pension', 'gift', 'care', 'home'], leeg: 'Lijfrente, giften, zorgkosten en je woning: wat je van je inkomen mag aftrekken.' },
  { id: 'box3', label: 'Box 3', soorten: ['bank'], leeg: 'Je bankrekeningen, beleggingen en schulden, met de stand op 1 januari.' },
  { id: 'overig', label: 'Overig', soorten: ['other'], leeg: '' },
]

// Per onderdeel de posten en hoeveel er binnen is → [{ ...deel, posten, binnen, totaal, nodig }]
export function delenOverzicht(posten) {
  return AANGIFTE_DELEN.map((deel) => {
    const vanDeel = posten.filter((p) => deel.soorten.includes(p.kind))
    const tellend = vanDeel.filter(telt)
    return {
      ...deel,
      posten: vanDeel,
      binnen: tellend.filter((p) => p.status === 'received').length,
      totaal: tellend.length,
      nodig: vanDeel.filter((p) => p.status === 'expected').length,
    }
  }).filter((d) => d.id !== 'overig' || d.posten.length > 0)
}

// Het lopende jaar (of later): de meeste stukken kunnen er nog niet zijn
export const verzamelJaar = (jaar, nu = new Date()) => jaar >= nu.getFullYear()

// De posten van een tab in groepen, met per groep wat de aangifte vraagt:
// - box 3 per type (bank, beleggingen, schulden): de stand op 1 januari opgeteld
// - inkomen per type: het fiscaal loon opgeteld; per onderneming omzet, kosten en winst
// - aftrekposten per soort; giften gewoon en periodiek apart (voor gewone geldt een drempel)
// "Niet nodig" en giften die geen ANBI zijn tellen niet mee. Met het filter "nog nodig" alleen de
// verwachte posten, zonder totalen (die zouden dan maar een deel zijn).
// → [{ sleutel, label, icoon?, info?, posten, totaal: { centen, wat, aftrek? } | null, voet: [{ label, centen, wat }], letOp? }]
export function aangifteGroepen(deel, alleenNodig) {
  let indeling
  if (deel.id === 'box3') {
    indeling = Object.entries(BOX3_TYPES).map(([type, t]) => ({ sleutel: type, label: t.meervoud, hoort: (p) => box3Type(p) === type }))
  } else if (deel.id === 'inkomen') {
    indeling = Object.entries(INKOMEN_TYPES).map(([type, t]) => ({ sleutel: type, label: t.meervoud, hoort: (p) => inkomenType(p) === type }))
  } else {
    indeling = deel.soorten.map((soort) => ({
      sleutel: soort,
      label: BELASTING_SOORTEN[soort].label,
      icoon: BELASTING_SOORTEN[soort].icoon,
      hoort: (p) => p.kind === soort,
    }))
  }
  return indeling
    .map(({ hoort, ...g }) => {
      const alle = deel.posten.filter(hoort)
      const posten = alleenNodig ? alle.filter((p) => p.status === 'expected') : alle
      return { ...g, posten, ...(alleenNodig ? { totaal: null, voet: [] } : aangifte(g.sleutel, alle.filter(telt))) }
    })
    .filter((g) => g.posten.length > 0)
}

// Optellen; null als nog geen enkele post een bedrag heeft
const optellen = (posten, bedrag = (p) => p.amount) => {
  const met = posten.map(bedrag).filter((c) => c != null)
  return met.length ? met.reduce((t, c) => t + c, 0) : null
}

const INFO = {
  bank: 'Het saldo, zoals je het in de aangifte invult.',
  investment: 'De waarde, zoals je die in de aangifte invult.',
  debt: 'Telt af van je bezit (boven een drempel).',
  salary: 'Staat meestal al in de aangifte: controleer het met het fiscaal loon van je jaaropgave.',
  business: 'Omzet en kosten zonder btw, over het hele jaar.',
  gift: 'Alleen giften aan een ANBI tellen. Voor gewone giften geldt een drempel (1% van je inkomen, minstens € 60), die de aangifte zelf aftrekt. Periodieke giften tellen zonder drempel.',
}

function aangifte(sleutel, posten) {
  const groep = { info: INFO[sleutel], totaal: null, voet: [] }
  if (sleutel === 'business') {
    // Per onderneming omzet, kosten en winst (bij meer dan één met de naam erbij)
    groep.voet = posten.flatMap((p) => {
      const b = p.business ?? {}
      const winst = zzpWinst(b)
      const naam = posten.length > 1 ? `${p.title}: ` : ''
      return [
        { label: `${naam}Omzet`, centen: b.revenue ?? null, wat: 'Omzet' },
        { label: `${naam}Kosten`, centen: b.costs ?? null, wat: 'Kosten' },
        { label: `${naam}${winst != null && winst < 0 ? 'Verlies' : 'Winst'}`, centen: winst == null ? null : Math.abs(winst), wat: 'Winst' },
      ]
    })
    return groep
  }
  if (sleutel === 'gift') {
    const tellend = posten.filter((p) => p.gift?.anbi !== false)
    const gewoon = tellend.filter((p) => !p.periodic)
    const periodiek = tellend.filter((p) => p.periodic)
    if (periodiek.length === 0) {
      groep.totaal = { centen: optellen(gewoon), wat: 'Gewone giften' }
    } else {
      groep.totaal = { centen: optellen(tellend), wat: 'Giften' }
      groep.voet = [
        gewoon.length > 0 && { label: `Gewone giften · ${gewoon.length}`, centen: optellen(gewoon), wat: 'Gewone giften' },
        { label: `Periodieke giften · ${periodiek.length}`, centen: optellen(periodiek), wat: 'Periodieke giften' },
      ].filter(Boolean)
    }
    return groep
  }
  groep.totaal = { centen: optellen(posten), wat: BOX3_TYPES[sleutel]?.meervoud ?? INKOMEN_TYPES[sleutel]?.meervoud ?? BELASTING_SOORTEN[sleutel]?.label, aftrek: sleutel === 'debt' }
  if (sleutel === 'investment') {
    const dividend = optellen(posten, (p) => p.box3?.dividendTaxNl || null)
    const bron = optellen(posten, (p) => p.box3?.foreignTax || null)
    groep.voet = [
      dividend && { label: 'Ingehouden dividendbelasting', centen: dividend, wat: 'Dividendbelasting' },
      bron && { label: 'Buitenlandse bronbelasting', centen: bron, wat: 'Bronbelasting' },
    ].filter(Boolean)
  }
  if (sleutel === 'salary') {
    if (posten.length > 1) groep.voet = [{ label: 'Ingehouden loonheffing, samen', centen: optellen(posten, (p) => p.wage?.wageTax), wat: 'Loonheffing' }]
    // Loonheffingskorting bij twee werkgevers tegelijk: dan moet je vaak bijbetalen
    if (posten.filter((p) => p.wage?.taxCredit === true).length > 1) groep.letOp = 'Loonheffingskorting bij meer dan één werkgever: reken op bijbetalen.'
  }
  return groep
}

export const isAfbeelding = (document) => document.contentType.startsWith('image/')
export const ACCEPTEER = 'application/pdf,.pdf,image/jpeg,image/png,image/webp'
export const MAX_MB = 30

// Foto's van een telefoon zijn vaak 5–10 MB. Verkleinen naar hoogstens 2400 px (JPEG): scherp
// genoeg om te lezen, kleiner om te bewaren, en Claude neemt foto's tot 5 MB.
// PDF's en kleine foto's blijven zoals ze zijn. Lukt het niet (oude browser), dan het origineel.
const MAX_PX = 2400
export async function verklein(bestand) {
  if (!/^image\/(jpeg|png|webp)$/.test(bestand.type) || bestand.size < 1.5 * 1024 * 1024) return bestand
  try {
    const beeld = await createImageBitmap(bestand, { imageOrientation: 'from-image' })
    const schaal = Math.min(1, MAX_PX / Math.max(beeld.width, beeld.height))
    const doek = document.createElement('canvas')
    doek.width = Math.round(beeld.width * schaal)
    doek.height = Math.round(beeld.height * schaal)
    doek.getContext('2d').drawImage(beeld, 0, 0, doek.width, doek.height)
    beeld.close()
    const blob = await new Promise((klaar) => doek.toBlob(klaar, 'image/jpeg', 0.85))
    if (!blob || blob.size >= bestand.size) return bestand
    return new File([blob], bestand.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return bestand
  }
}

// Gekozen bestanden controleren en verkleinen → { bestanden } of { fout }
export async function voorbereiden(lijst) {
  const gekozen = [...(lijst ?? [])]
  const klaar = await Promise.all(gekozen.map(verklein))
  const teGroot = klaar.find((f) => f.size > MAX_MB * 1024 * 1024)
  return teGroot ? { fout: `${teGroot.name} is groter dan ${MAX_MB} MB` } : { bestanden: klaar }
}
