// Widget "Mijn huis": onderhoud dat te laat is of binnen een week moet.
// Voor de gratis app Scriptable op iPhone en iPad. Gemaakt in Mijn huis, bij Instellingen.
// De code hieronder is van jou: wie hem heeft, kan je onderhoudstaken lezen (verder niets).
// Deel dit script dus niet. Intrekken kan in Mijn huis, bij Instellingen.

const ADRES = '__ADRES__'
const CODE = '__CODE__'
const APP = '__APP__'

const DAGEN_VOORUIT = 7 // zelfde grens als "deze week" in de app
const VERVERS_NA = 60 // minuten; iOS bepaalt zelf het echte moment

const kleur = (licht, donker) => Color.dynamic(new Color(licht), new Color(donker))
const KLEUR = {
  vlak: kleur('#fbf7f0', '#251d18'),
  tekst: kleur('#2e2118', '#f4eee4'),
  zwak: kleur('#6f5b4a', '#b09d8a'),
  rood: kleur('#9b2c26', '#f29a8c'),
  oker: kleur('#80520a', '#e3b45f'),
  groen: kleur('#4d6528', '#a9c27c'),
}

// ---------- Gegevens ----------

// Lukt het ophalen niet, dan tonen we wat er de vorige keer was
async function haalTaken() {
  const bestanden = FileManager.local()
  const pad = bestanden.joinPath(bestanden.documentsDirectory(), 'mijn-huis-onderhoud.json')
  try {
    const verzoek = new Request(ADRES)
    verzoek.headers = { Authorization: `Bearer ${CODE}` }
    verzoek.timeoutInterval = 20 // de server moet soms eerst wakker worden
    const taken = await verzoek.loadJSON()
    if (verzoek.response.statusCode === 401) {
      if (bestanden.fileExists(pad)) bestanden.remove(pad)
      return { fout: 'Niet meer gekoppeld. Maak in Mijn huis een nieuw script.' }
    }
    if (verzoek.response.statusCode !== 200 || !Array.isArray(taken)) throw new Error('Geen goed antwoord')
    bestanden.writeString(pad, JSON.stringify({ taken, sinds: Date.now() }))
    return { taken }
  } catch {
    try {
      const { taken, sinds } = JSON.parse(bestanden.readString(pad))
      return { taken, oud: new Date(sinds) }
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

function beginscherm(widget, { open, volgende, oud, fout }, formaat) {
  widget.backgroundColor = KLEUR.vlak
  widget.setPadding(14, 14, 12, 14)
  const klein = formaat === 'small'

  const kop = widget.addStack()
  kop.centerAlignContent()
  tekst(kop, 'Onderhoud', Font.semiboldSystemFont(13), KLEUR.zwak)
  kop.addSpacer(null)
  if (open.length) tekst(kop, String(open.length), Font.boldRoundedSystemFont(20), kleurVan(open[0]))

  if (fout) {
    widget.addSpacer(null)
    tekst(widget, fout, Font.systemFont(13), KLEUR.tekst, 4)
    widget.addSpacer(null)
    return
  }

  if (open.length) {
    const plek = { small: 2, medium: 2, large: 6, extraLarge: 6 }[formaat] ?? 2
    const getoond = open.slice(0, plek)
    widget.addSpacer(8)
    getoond.forEach((taak, i) => {
      if (i) widget.addSpacer(7)
      taakRij(widget, taak, !klein)
    })
    widget.addSpacer(null)
    const meer = open.length - getoond.length
    if (meer && !oud) tekst(widget, `en nog ${meer}`, Font.systemFont(11), KLEUR.zwak)
  } else {
    widget.addSpacer(null)
    tekst(widget, 'Alles bij', Font.boldSystemFont(klein ? 20 : 24), KLEUR.groen)
    if (volgende) {
      widget.addSpacer(4)
      tekst(widget, `Hierna: ${volgende.title}`, Font.systemFont(12), KLEUR.tekst, 2)
      tekst(widget, wanneer(volgende), Font.systemFont(11), KLEUR.zwak)
    }
    widget.addSpacer(null)
  }
  if (oud) {
    const dag = oud.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
    tekst(widget, `Geen verbinding, stand van ${dag}`, Font.systemFont(10), KLEUR.zwak)
  }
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

// ---------- Tonen ----------

const formaat = config.widgetFamily ?? 'medium' // in Scriptable zelf: een voorbeeld
const { taken = [], oud, fout } = await haalTaken()
const metDagen = taken.map((taak) => ({ ...taak, dagen: dagenTot(taak.due) }))
const stand = {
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
else await widget.presentMedium()
Script.complete()
