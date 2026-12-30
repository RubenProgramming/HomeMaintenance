// Een namaak-Scriptable voor de test: onthoudt wat er in de widget komt, zodat we het script echt kunnen draaien.
// Alleen wat hier staat bestaat; gebruikt het script iets anders, dan gaat de test stuk.

class Vak {
  constructor(soort) {
    this.soort = soort
    this.delen = []
  }
  addText(tekst) {
    if (typeof tekst !== 'string') throw new Error('addText wil tekst') // zo doet Scriptable het ook
    return this.erbij({ soort: 'tekst', tekst, centerAlignText() { this.midden = true } })
  }
  addStack() { return this.erbij(new Vak('stack')) }
  addSpacer(lengte) { return this.erbij({ soort: 'ruimte', lengte }) }
  erbij(deel) {
    this.delen.push(deel)
    return deel
  }
  setPadding(...rand) { this.rand = rand }
  layoutVertically() { this.verticaal = true }
  centerAlignContent() { this.midden = true }
}

const font = (gewicht, rond) => (maat) => ({ gewicht, maat, rond })

// server(adres, verzoek) → { status, json }, of een fout als er geen verbinding is. schijf: Map die tussen twee keer
// draaien blijft bestaan. formaat null = in Scriptable zelf. invoer: wat je in elk venster typt en kiest ([tekst, knop]).
// foto: { size } die je kiest uit Foto's.
// opdracht en opdrachtTeksten: wat de app Opdrachten meegeeft, als parameter of als tekst.
export async function draai(script, { formaat = 'large', server, schijf = new Map(), parameters = {}, invoer = [], opdracht = null, opdrachtTeksten = [], foto = null, schermhoogte = 2532 }) {
  const uit = { verzoeken: [], schijf, vensters: [] }
  class Color {
    constructor(hex, dekking = 1) { this.licht = this.donker = dekking === 1 ? hex : `${hex}/${dekking}` }
    static dynamic(licht, donker) { return { licht: licht.licht, donker: donker.donker } }
  }
  class Request {
    constructor(adres) {
      this.adres = adres
      uit.verzoeken.push(this)
    }
    async loadJSON() {
      const { status, json } = await server(this.adres, this)
      this.response = { statusCode: status }
      return json
    }
    async loadString() { return JSON.stringify(await this.loadJSON()) }
  }
  class Alert {
    constructor() { this.knoppen = [] }
    addTextField(hint, tekst) { this.tekst = tekst }
    addAction(naam) { this.knoppen.push(naam) }
    addCancelAction() {}
    textFieldValue() { return this.tekst }
    async present() {
      uit.vensters.push({ titel: this.title, uitleg: this.message, tekst: this.tekst })
      if (!this.knoppen.length) return -1 // alleen een melding
      if (!invoer.length) throw new Error('Onverwacht venster')
      const [tekst, knop] = invoer.shift()
      this.tekst = tekst ?? this.tekst
      return this.knoppen.indexOf(knop)
    }
  }
  class DrawContext {
    drawImageAtPoint(beeld, punt) { this.getekend = { beeld, punt } }
    getImage() { return { size: this.size, uit: this.getekend, scherp: this.respectScreenScale } }
  }
  const omgeving = {
    Device: { screenResolution: () => ({ width: 1170, height: schermhoogte }) },
    DrawContext,
    Photos: { fromLibrary: async () => foto ?? Promise.reject(new Error('geen foto')) },
    Point: class { constructor(x, y) { Object.assign(this, { x, y }) } },
    Alert,
    args: { queryParameters: parameters, shortcutParameter: opdracht, plainTexts: opdrachtTeksten },
    Color,
    Request,
    ListWidget: class extends Vak {
      constructor() { super('widget') }
      async presentLarge() { uit.widget = this }
    },
    Size: class { constructor(width, height) { Object.assign(this, { width, height }) } },
    Font: {
      systemFont: font(400), mediumSystemFont: font(500), semiboldSystemFont: font(600), boldSystemFont: font(700),
      boldRoundedSystemFont: font(700, true),
    },
    FileManager: {
      local: () => ({
        documentsDirectory: () => '/documenten',
        joinPath: (a, b) => `${a}/${b}`,
        fileExists: (pad) => schijf.has(pad),
        remove: (pad) => schijf.delete(pad),
        writeString: (pad, tekst) => schijf.set(pad, tekst),
        readString: (pad) => schijf.get(pad),
        writeImage: (pad, beeld) => schijf.set(pad, beeld),
        // Verkleind tot hoogstens 500 breed of hoog, zoals op een echte iPhone in een widget
        readImage: (pad) => {
          const beeld = schijf.get(pad)
          const { width, height } = beeld.size
          const deel = Math.min(1, 500 / Math.max(width, height))
          return { ...beeld, size: { width: width * deel, height: height * deel } }
        },
      }),
    },
    config: { widgetFamily: formaat, runsInWidget: formaat !== null },
    Script: { name: () => 'Mijn huis', setWidget: (widget) => { uit.widget = widget }, setShortcutOutput: (tekst) => { uit.antwoord = tekst }, complete: () => { uit.klaar = true } },
  }
  const AsyncFunction = (async () => {}).constructor
  await new AsyncFunction(...Object.keys(omgeving), script)(...Object.values(omgeving))
  return uit
}

// Alle tekst in de widget, van boven naar beneden
export const teksten = (vak) => vak.delen.flatMap((deel) => (deel.delen ? teksten(deel) : deel.soort === 'tekst' ? [deel.tekst] : []))
