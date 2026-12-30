// Widget "Mijn huis": je algemene lijst, en daaronder het onderhoud dat te laat is of binnen een week moet.
// Voor de gratis app Scriptable op iPhone en iPad. Gemaakt in Mijn huis, bij Instellingen.
// De code hieronder is van jou: wie hem heeft, kan je onderhoudstaken en je algemene lijst lezen, en er taken bij
// zetten. Verder niets. Deel dit script dus niet. Intrekken kan in Mijn huis, bij Instellingen.

const SERVER = '__SERVER__'
const CODE = '__CODE__'
const APP = '__APP__'

const DAGEN_VOORUIT = 7 // zelfde grens als "deze week" in de app
const VERVERS_NA = 60 // minuten; iOS bepaalt zelf het echte moment

const kleur = (licht, donker) => Color.dynamic(new Color(licht), new Color(donker))
const KLEUR = {
  vlak: kleur('#fbf7f0', '#251d18'),
  waas: Color.dynamic(new Color('#fbf7f0', 0.6), new Color('#251d18', 0.6)), // over je achtergrondfoto; houdt de tekst leesbaar
  tekst: kleur('#2e2118', '#f4eee4'),
  zwak: kleur('#6f5b4a', '#b09d8a'),
  rood: kleur('#9b2c26', '#f29a8c'),
  oker: kleur('#80520a', '#e3b45f'),
  groen: kleur('#4d6528', '#a9c27c'),
  accent: kleur('#ad4a22', '#e88a63'),
  rand: kleur('#d5c7b3', '#4a3c30'),
}

// ---------- Gegevens ----------

const ONTKOPPELD = 'Niet meer gekoppeld. Maak in Mijn huis een nieuw script.'

function maakVerzoek(pad) {
  const verzoek = new Request(SERVER + pad)
  verzoek.headers = { Authorization: `Bearer ${CODE}` }
  verzoek.timeoutInterval = 20 // de server moet soms eerst wakker worden
  return verzoek
}

async function haal(pad) {
  const verzoek = maakVerzoek(pad)
  const antwoord = await verzoek.loadJSON()
  const code = verzoek.response.statusCode
  if (code !== 200 && code !== 401) throw new Error('Geen goed antwoord')
  return code === 401 ? null : antwoord
}

// Lukt het ophalen niet, dan tonen we wat er de vorige keer was
async function haalAlles() {
  const bestanden = FileManager.local()
  const pad = bestanden.joinPath(bestanden.documentsDirectory(), 'mijn-huis-onderhoud.json')
  try {
    const [taken, lijst] = await Promise.all([haal('/widget/onderhoud'), haal('/widget/lijstjes')])
    if (!taken || !lijst) {
      if (bestanden.fileExists(pad)) bestanden.remove(pad)
      return { fout: ONTKOPPELD }
    }
    bestanden.writeString(pad, JSON.stringify({ taken, lijst, sinds: Date.now() }))
    return { taken, lijst }
  } catch {
    try {
      const { taken, lijst, sinds } = JSON.parse(bestanden.readString(pad))
      return { taken, lijst, oud: new Date(sinds) }
    } catch {
      return { fout: 'Geen verbinding met Mijn huis.' }
    }
  }
}

// "2027-03-01" → hoeveel dagen vanaf vandaag. In UTC, zodat zomertijd er niet tussen komt.
function dagenTot(datum) {
  const nu = new Date()
  const [jaar, maand, dag] = datum.split('-').map(Number)
  return Math.round((Date.UTC(jaar, maand - 1, dag) - Date.UTC(nu.getFullYear(), nu.getMonth(), nu.getDate())) / 86400000)
}

function wanneer({ due, dagen }) {
  if (dagen < 0) return `${-dagen} ${dagen === -1 ? 'dag' : 'dagen'} te laat`
  if (dagen === 0) return 'Vandaag'
  if (dagen === 1) return 'Morgen'
  const [jaar, maand, dag] = due.split('-').map(Number)
  const datum = new Date(jaar, maand - 1, dag)
  if (dagen < 7) return datum.toLocaleDateString('nl-NL', { weekday: 'long' })
  const metJaar = jaar === new Date().getFullYear() ? {} : { year: 'numeric' }
  return datum.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', ...metJaar })
}

// Zelfde volgorde als in de app: vandaag en te laat eerst, daarna zoals je daar gekozen hebt
function opVolgorde({ items, sort }) {
  const todos = items.map((todo) => ({ ...todo, dagen: todo.due ? dagenTot(todo.due) : null }))
  if (sort === 'alphabet') todos.sort((a, b) => a.title.localeCompare(b.title, 'nl', { numeric: true, sensitivity: 'base' }))
  else if (sort !== 'oldest') todos.reverse()
  const isNu = (todo) => todo.dagen !== null && todo.dagen <= 0
  return [...todos.filter(isNu).sort((a, b) => a.dagen - b.dagen), ...todos.filter((todo) => !isNu(todo))]
}

const kleurVan = (taak) => (taak.dagen < 0 ? KLEUR.rood : KLEUR.oker)

// ---------- Beginscherm ----------

function tekst(plek, inhoud, font, kleur, regels = 1) {
  const t = plek.addText(inhoud)
  t.font = font
  if (kleur) t.textColor = kleur
  t.lineLimit = regels
  return t
}

function taakRij(widget, taak, metApparaat) {
  const rij = widget.addStack()
  rij.centerAlignContent()
  rij.spacing = 8
  const streep = rij.addStack()
  streep.size = new Size(3, 28)
  streep.cornerRadius = 1.5
  streep.backgroundColor = kleurVan(taak)
  const kolom = rij.addStack()
  kolom.layoutVertically()
  tekst(kolom, taak.title, Font.semiboldSystemFont(13), KLEUR.tekst).minimumScaleFactor = 0.8 // iets kleiner voor een lange naam
  const onder = kolom.addStack()
  tekst(onder, wanneer(taak), Font.mediumSystemFont(11), kleurVan(taak))
  if (metApparaat) tekst(onder, ` · ${taak.asset}`, Font.systemFont(11), KLEUR.zwak)
}

function todoRij(plek, todo, metDatum) {
  const rij = plek.addStack()
  rij.centerAlignContent()
  rij.spacing = 8
  const rondje = rij.addStack()
  rondje.size = new Size(12, 12)
  rondje.cornerRadius = 6
  rondje.borderWidth = 1.5
  rondje.borderColor = todo.dagen === null || todo.dagen > 0 ? KLEUR.zwak : kleurVan(todo)
  tekst(rij, todo.title, Font.systemFont(13), KLEUR.tekst)
  if (metDatum && todo.dagen !== null) {
    rij.addSpacer(null)
    tekst(rij, wanneer(todo), Font.mediumSystemFont(11), todo.dagen > 0 ? KLEUR.zwak : kleurVan(todo))
  }
}

function kopje(plek, naam, aantal, kleur) {
  const kop = plek.addStack()
  kop.centerAlignContent()
  kop.spacing = 5
  tekst(kop, naam, Font.semiboldSystemFont(13), KLEUR.zwak)
  if (aantal) tekst(kop, String(aantal), Font.boldRoundedSystemFont(13), kleur)
  kop.addSpacer(null)
  return kop
}

// Eigen tikplek: opent dit script in Scriptable met een invoerveld. iOS staat dat niet toe op een kleine widget.
function plusKnop(kop, opschrift) {
  const knop = kop.addStack()
  knop.url = `scriptable:///run/${encodeURIComponent(Script.name())}?actie=toevoegen`
  knop.setPadding(3, 9, 3, 9)
  knop.cornerRadius = 10
  knop.borderWidth = 1
  knop.borderColor = KLEUR.rand
  tekst(knop, opschrift, Font.semiboldSystemFont(12), KLEUR.accent)
}

function todoLijst(plek, { todos, naam }, hoeveel, { knop, metDatum }) {
  const kop = kopje(plek, naam, todos.length, KLEUR.tekst)
  if (knop) plusKnop(kop, knop)
  plek.addSpacer(knop ? 5 : 7)
  todos.slice(0, hoeveel).forEach((todo, i) => {
    if (i) plek.addSpacer(6)
    todoRij(plek, todo, metDatum)
  })
  if (!todos.length) tekst(plek, 'Niets te doen', Font.systemFont(13), KLEUR.groen)
}

function onderhoudLijst(plek, { open, volgende }, hoeveel, metApparaat) {
  kopje(plek, 'Onderhoud', open.length, open.length ? kleurVan(open[0]) : KLEUR.zwak)
  plek.addSpacer(7)
  open.slice(0, hoeveel).forEach((taak, i) => {
    if (i) plek.addSpacer(7)
    taakRij(plek, taak, metApparaat)
  })
  if (open.length) return
  tekst(plek, 'Alles bij', Font.semiboldSystemFont(13), KLEUR.groen)
  if (volgende) tekst(plek, `Hierna: ${volgende.title}, ${wanneer(volgende)}`, Font.systemFont(11), KLEUR.zwak, 2)
}

// Het vlak waar alles op komt. Met een doorzichtige achtergrond: je foto, met een waas in de kleur van de app eroverheen.
function maakVlak(widget, formaat) {
  widget.backgroundColor = KLEUR.vlak
  const foto = leesAchtergrond(formaat)
  const scherm = SCHERMEN[Device.screenResolution().height]
  if (!foto || !scherm) {
    widget.setPadding(14, 14, 12, 14)
    return widget
  }
  widget.backgroundImage = foto
  widget.setPadding(0, 0, 0, 0)
  const vlak = widget.addStack()
  vlak.layoutVertically()
  // Niet de maat van de foto gebruiken: die leest Scriptable in een widget verkleind in. 3 beeldpunten per punt op al deze
  // iPhones, en iets te groot, zodat er langs de rand geen streepje zonder waas blijft.
  const [breed, hoog] = FORMATEN.find((f) => f.formaat === formaat).maat.map((m) => scherm[m] / 3 + 2 * OVER_DE_RAND)
  vlak.size = new Size(breed, hoog)
  vlak.backgroundColor = KLEUR.waas
  vlak.setPadding(...[14, 14, 12, 14].map((rand) => rand + OVER_DE_RAND))
  return vlak
}

function beginscherm(scherm, stand, formaat) {
  const widget = maakVlak(scherm, formaat)
  const { fout, oud, open } = stand

  if (fout) {
    kopje(widget, 'Mijn huis')
    widget.addSpacer(null)
    tekst(widget, fout, Font.systemFont(13), KLEUR.tekst, 4)
    widget.addSpacer(null)
    return
  }

  if (formaat === 'small') {
    todoLijst(widget, stand, 3, {})
    widget.addSpacer(null)
    if (!oud) {
      const klussen = open.length ? `${open.length} onderhoud` : 'Onderhoud is bij'
      tekst(widget, klussen, Font.mediumSystemFont(11), open.length ? kleurVan(open[0]) : KLEUR.groen)
    }
  } else if (formaat === 'medium') {
    const naast = widget.addStack()
    naast.spacing = 16
    const [links, rechts] = [naast.addStack(), naast.addStack()]
    for (const kolom of [links, rechts]) {
      kolom.layoutVertically()
      kolom.size = new Size(138, 0) // past ook op de smalste iPhone; 0 = zo hoog als nodig
    }
    todoLijst(links, stand, oud ? 3 : 4, { knop: '+' })
    onderhoudLijst(rechts, stand, 2, false)
    widget.addSpacer(null)
  } else {
    todoLijst(widget, stand, 5, { knop: '+ Taak', metDatum: true })
    widget.addSpacer(16)
    onderhoudLijst(widget, stand, 3, true)
    widget.addSpacer(null)
  }
  if (oud) {
    const dag = oud.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
    tekst(widget, `Geen verbinding, stand van ${dag}`, Font.systemFont(10), KLEUR.zwak)
  }
}

// ---------- Doorzichtige achtergrond ----------

// Een widget van Scriptable kan niet echt doorzichtig zijn. Daarom knippen we uit een schermafdruk van je lege beginscherm
// het stuk waar de widget staat. Maten in beeldpunten per schermhoogte, uit de scripts van mzeryck en ShawnSWu; 2532
// is nagemeten op een schermafdruk van iOS 26.
const OVER_DE_RAND = 6
const SCHERMEN = {
  2532: { klein: 485, breed: 1024, hoog: 1073, links: 73, rechts: 612, boven: 201, midden: 789, onder: 1377 },
  2556: { klein: 474, breed: 1017, hoog: 1062, links: 81, rechts: 624, boven: 240, midden: 828, onder: 1416 },
  2622: { klein: 486, breed: 1032, hoog: 1098, links: 87, rechts: 633, boven: 261, midden: 872, onder: 1485 },
  2796: { klein: 510, breed: 1092, hoog: 1146, links: 98, rechts: 681, boven: 252, midden: 888, onder: 1524 },
  2868: { klein: 510, breed: 1092, hoog: 1146, links: 114, rechts: 696, boven: 276, midden: 912, onder: 1548 },
}
const FORMATEN = [
  { naam: 'Groot', formaat: 'large', maat: ['breed', 'hoog'], plekken: { Bovenaan: ['links', 'boven'], Onderaan: ['links', 'midden'] } },
  {
    naam: 'Middel', formaat: 'medium', maat: ['breed', 'klein'],
    plekken: { Bovenaan: ['links', 'boven'], 'In het midden': ['links', 'midden'], Onderaan: ['links', 'onder'] },
  },
  {
    naam: 'Klein', formaat: 'small', maat: ['klein', 'klein'],
    plekken: {
      Linksboven: ['links', 'boven'], Rechtsboven: ['rechts', 'boven'], 'Links in het midden': ['links', 'midden'],
      'Rechts in het midden': ['rechts', 'midden'], Linksonder: ['links', 'onder'], Rechtsonder: ['rechts', 'onder'],
    },
  },
]

function achtergrondPad(formaat) {
  const bestanden = FileManager.local()
  return bestanden.joinPath(bestanden.documentsDirectory(), `mijn-huis-achtergrond-${formaat}.png`)
}

function leesAchtergrond(formaat) {
  const pad = achtergrondPad(formaat)
  return FileManager.local().fileExists(pad) ? FileManager.local().readImage(pad) : null
}

// Geeft de gekozen knop terug, of null bij annuleren
async function kies(titel, uitleg, knoppen) {
  const vraag = new Alert()
  vraag.title = titel
  vraag.message = uitleg
  for (const knop of knoppen) vraag.addAction(knop)
  vraag.addCancelAction('Annuleren')
  return knoppen[await vraag.present()] ?? null
}

async function maakDoorzichtig() {
  const uitleg = 'Je hebt een schermafdruk nodig van een lege pagina van je beginscherm. Houd je beginscherm ingedrukt, veeg naar rechts door tot de lege pagina en maak daar de afdruk.'
  if (!(await kies('Doorzichtige achtergrond', uitleg, ['Kies schermafdruk']))) return
  let foto
  try {
    foto = await Photos.fromLibrary()
  } catch {
    return // geen foto gekozen
  }
  const scherm = SCHERMEN[foto.size.height]
  if (!scherm) return meld('Dit lukt niet', 'Dit is geen schermafdruk, of deze iPhone ken ik nog niet.')
  const naam = await kies('Hoe groot is je widget?', '', FORMATEN.map((f) => f.naam))
  if (!naam) return
  const { formaat, maat, plekken } = FORMATEN.find((f) => f.naam === naam)
  const plek = await kies('Waar staat hij?', '', Object.keys(plekken))
  if (!plek) return
  const [breed, hoog] = maat.map((m) => scherm[m])
  const [x, y] = plekken[plek].map((p) => scherm[p])
  const doek = new DrawContext()
  doek.size = new Size(breed, hoog)
  doek.respectScreenScale = false
  doek.drawImageAtPoint(foto, new Point(-x, -y))
  FileManager.local().writeImage(achtergrondPad(formaat), doek.getImage())
  await meld('Klaar', 'Je widget krijgt deze achtergrond zodra iOS hem ververst. Verplaats je hem of kies je een andere achtergrondfoto, doe dit dan opnieuw.')
}

function maakGewoon() {
  for (const { formaat } of FORMATEN) {
    if (leesAchtergrond(formaat)) FileManager.local().remove(achtergrondPad(formaat))
  }
}

// Als je het script zelf afspeelt in Scriptable
async function menu() {
  const [voorbeeld, doorzichtig, gewoon] = ['Voorbeeld bekijken', 'Doorzichtige achtergrond', 'Gewone achtergrond']
  const heeftFoto = FORMATEN.some(({ formaat }) => leesAchtergrond(formaat))
  const keuze = await kies('Mijn huis', '', [voorbeeld, doorzichtig, ...(heeftFoto ? [gewoon] : [])])
  if (keuze === doorzichtig) await maakDoorzichtig()
  if (keuze === gewoon) maakGewoon()
  return keuze === voorbeeld || keuze === gewoon
}

// ---------- Toegangsscherm (iOS kiest daar zelf de kleur) ----------

function toegangsscherm(widget, { open, volgende, fout }, formaat) {
  const aantal = open.length
  if (formaat === 'accessoryCircular') {
    widget.addAccessoryWidgetBackground = true
    tekst(widget, fout ? '?' : String(aantal), Font.boldRoundedSystemFont(22)).centerAlignText()
    tekst(widget, aantal === 1 ? 'klus' : 'klussen', Font.systemFont(9)).centerAlignText()
    return
  }
  if (formaat === 'accessoryInline') {
    widget.addText(fout ? 'Onderhoud: geen gegevens' : aantal ? `${aantal} ${aantal === 1 ? 'klus' : 'klussen'} open` : 'Onderhoud is bij')
    return
  }
  if (fout) {
    tekst(widget, fout, Font.systemFont(12), null, 3)
  } else if (aantal) {
    tekst(widget, open[0].title, Font.semiboldSystemFont(14))
    tekst(widget, wanneer(open[0]), Font.systemFont(12))
    if (aantal > 1) tekst(widget, `en nog ${aantal - 1}`, Font.systemFont(12))
  } else {
    tekst(widget, 'Onderhoud is bij', Font.semiboldSystemFont(14))
    if (volgende) tekst(widget, `Hierna: ${volgende.title}`, Font.systemFont(12), null, 2)
  }
}

// ---------- Een taak toevoegen (in Scriptable zelf: in een widget kun je niet typen) ----------

async function meld(titel, uitleg) {
  const melding = new Alert()
  melding.title = titel
  melding.message = uitleg
  melding.addCancelAction('Oké')
  await melding.present()
}

// Geeft een foutmelding terug, of null als het gelukt is
async function bewaar(title) {
  const verzoek = maakVerzoek('/widget/lijstjes')
  verzoek.method = 'POST'
  verzoek.headers = { ...verzoek.headers, 'Content-Type': 'application/json' }
  verzoek.body = JSON.stringify({ title })
  try {
    await verzoek.loadString()
  } catch {
    return 'Geen verbinding met Mijn huis. Probeer het nog eens.'
  }
  const code = verzoek.response.statusCode
  if (code === 201) return null
  if (code === 401) return ONTKOPPELD
  if (code === 409) return 'Je lijst is vol. Wis eerst afgeronde taken in Mijn huis.'
  if (code === 422) return 'Een taak mag hoogstens 200 tekens lang zijn.'
  return 'Er ging iets mis. Probeer het nog eens.'
}

async function voegToe() {
  let invoer = ''
  for (;;) {
    const vraag = new Alert()
    vraag.title = 'Nieuwe taak'
    vraag.message = 'Komt op je algemene lijst.'
    vraag.addTextField('Wat moet er gebeuren?', invoer)
    vraag.addAction('Toevoegen')
    vraag.addAction('Toevoegen en nog een')
    vraag.addCancelAction('Annuleren')
    const keuze = await vraag.present()
    if (keuze === -1) return
    invoer = vraag.textFieldValue(0).trim()
    if (!invoer) continue
    const fout = await bewaar(invoer)
    if (fout) {
      await meld('Niet toegevoegd', fout) // wat je typte blijft staan
      continue
    }
    if (keuze === 0) return
    invoer = ''
  }
}

// Vanuit de app Opdrachten: die vraagt de taak zelf, in een veldje over je beginscherm, en geeft hem hier door. Het ene
// blok van Scriptable doet dat als parameter, het andere als tekst (Input Type: Text). Scriptable blijft dan dicht, dus
// hier niets laten zien: de tekst gaat terug naar de opdracht.
async function voegToeViaOpdracht(parameter) {
  const taak = String(parameter).replace(/\s+/g, ' ').trim()
  if (!taak) return 'Niets toegevoegd: er stond geen taak.'
  const fout = await bewaar(taak)
  return fout ? `Niet toegevoegd: ${taak}. ${fout}` : `Toegevoegd: ${taak}`
}

// ---------- Tonen ----------

async function toon() {
  if (!config.runsInWidget) {
    if (args.queryParameters.actie === 'toevoegen') await voegToe()
    else if (!(await menu())) return
  }

  const formaat = config.widgetFamily ?? 'large' // in Scriptable zelf: een voorbeeld, en na toevoegen de nieuwe stand
  const { taken = [], lijst = { name: 'Algemeen', items: [] }, oud, fout } = await haalAlles()
  const metDagen = taken.map((taak) => ({ ...taak, dagen: dagenTot(taak.due) }))
  const stand = {
    naam: lijst.name,
    todos: opVolgorde(lijst),
    open: metDagen.filter((taak) => taak.dagen <= DAGEN_VOORUIT),
    volgende: metDagen.find((taak) => taak.dagen > DAGEN_VOORUIT),
    oud,
    fout,
  }

  const widget = new ListWidget()
  widget.url = APP
  widget.refreshAfterDate = new Date(Date.now() + VERVERS_NA * 60 * 1000)
  if (formaat.startsWith('accessory')) toegangsscherm(widget, stand, formaat)
  else beginscherm(widget, stand, formaat)

  if (config.runsInWidget) Script.setWidget(widget)
  else await widget.presentLarge()
}

const uitOpdracht = args.shortcutParameter ?? args.plainTexts?.[0]
if (uitOpdracht != null) Script.setShortcutOutput(await voegToeViaOpdracht(uitOpdracht))
else await toon()
Script.complete()
