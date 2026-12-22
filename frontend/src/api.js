// Alle communicatie met de backend staat in dit ene bestand.
// Elke functie hier hoort bij precies één endpoint in backend/routers/*.py.
// Pagina's roepen deze functies aan en hoeven zelf niets van URL's te weten.

const BASIS = '/api' // zie de proxy in vite.config.js

async function verzoek(pad, { methode = 'GET', body } = {}) {
  // FormData (bestand uploaden): de browser zet zelf het juiste Content-Type
  const formulier = body instanceof FormData
  const response = await fetch(BASIS + pad, {
    method: methode,
    headers: body && !formulier ? { 'Content-Type': 'application/json' } : undefined,
    body: formulier ? body : body ? JSON.stringify(body) : undefined,
  })

  if (!response.ok) {
    // FastAPI stuurt fouten terug als { "detail": "..." }.
    // Bij validatiefouten (422) is detail een lijst met per veld wat er mis is.
    let melding = `Server gaf ${response.status}`
    try {
      const fout = await response.json()
      if (typeof fout.detail === 'string') melding = fout.detail
      else if (Array.isArray(fout.detail)) {
        melding = fout.detail.map((d) => `${d.loc.at(-1)}: ${d.msg}`).join(', ')
      }
    } catch {
      // geen JSON in de foutmelding, dan houden we de standaardmelding
    }
    throw new Error(melding)
  }

  // 204 No Content (bijv. bij archiveren) heeft geen body
  if (response.status === 204) return null
  return response.json()
}

// ---------- Apparaten (routers/assets.py) ----------

export const getAssets = (inclusiefGearchiveerd = false) =>
  verzoek(`/assets?include_archived=${inclusiefGearchiveerd}`)

export const getAsset = (id) => verzoek(`/assets/${id}`)

export const createAsset = (asset) =>
  verzoek('/assets', { methode: 'POST', body: asset })

export const updateAsset = (id, wijzigingen) =>
  verzoek(`/assets/${id}`, { methode: 'PATCH', body: wijzigingen })

export const archiveAsset = (id) =>
  verzoek(`/assets/${id}`, { methode: 'DELETE' })

export const restoreAsset = (id) =>
  verzoek(`/assets/${id}/restore`, { methode: 'POST' })

// Wat er verdwijnt bij definitief verwijderen: { taken, logs }
export const getAssetOmvang = (id) => verzoek(`/assets/${id}/omvang`)

// Definitief weg, met taken en logboek. Alleen voor een gearchiveerd apparaat.
export const deleteAssetDefinitief = (id) =>
  verzoek(`/assets/${id}/definitief`, { methode: 'DELETE' })

// ---------- Bestanden en logfoto's (routers/bestanden.py) ----------

// soort: typeplate, warranty, receipt, photo of other (zie utils/bestanden.js). Geeft het apparaat terug.
export function addAssetBestand(assetId, bestand, soort) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  formulier.append('soort', soort)
  return verzoek(`/assets/${assetId}/bestanden`, { methode: 'POST', body: formulier })
}

export function updateAssetBestand(assetId, fileId, soort) {
  const formulier = new FormData()
  formulier.append('soort', soort)
  return verzoek(`/assets/${assetId}/bestanden/${fileId}`, { methode: 'PATCH', body: formulier })
}

export const deleteAssetBestand = (assetId, fileId) =>
  verzoek(`/assets/${assetId}/bestanden/${fileId}`, { methode: 'DELETE' })

// Foto bij een logregel (na afvinken of vastleggen). Geeft de logregel terug.
export function addLogFoto(logId, foto) {
  const formulier = new FormData()
  formulier.append('bestand', foto)
  return verzoek(`/logs/${logId}/fotos`, { methode: 'POST', body: formulier })
}

export const deleteLogFoto = (logId, fileId) =>
  verzoek(`/logs/${logId}/fotos/${fileId}`, { methode: 'DELETE' })

// Adres van een bestand of logfoto zelf (voor <img> of om te openen; de sleutel zet de proxy erbij)
export const bestandUrl = (fileId) => `${BASIS}/bestanden/${fileId}`
export async function getBestandPdf(fileId) {
  const response = await fetch(bestandUrl(fileId))
  if (!response.ok) throw new Error(`Server gaf ${response.status}`)
  return response.arrayBuffer()
}

// ---------- Handleiding (routers/handleiding.py) ----------

// bron: een File (PDF) of een link (string). Vervangt een eerdere handleiding. Geeft het apparaat terug.
export function addHandleiding(assetId, bron) {
  const formulier = new FormData()
  if (typeof bron === 'string') formulier.append('url', bron)
  else formulier.append('bestand', bron)
  return verzoek(`/assets/${assetId}/handleiding`, { methode: 'POST', body: formulier })
}

export const deleteHandleiding = (assetId) =>
  verzoek(`/assets/${assetId}/handleiding`, { methode: 'DELETE' })

// Claude leest de handleiding: { tasks: [...], brand, model, specs }. Wordt bewaard;
// opnieuw = true laat hem nog een keer lezen (kost weer een paar cent).
export const getHandleidingVoorstellen = (assetId, opnieuw = false) =>
  verzoek(`/assets/${assetId}/handleiding/voorstellen?opnieuw=${opnieuw}`, { methode: 'POST' })

// De PDF zelf (voor de lezer in de app)
export async function getHandleidingPdf(assetId) {
  const response = await fetch(`${BASIS}/assets/${assetId}/handleiding`)
  if (!response.ok) throw new Error(response.status === 404 ? 'Geen handleiding bij dit apparaat' : `Server gaf ${response.status}`)
  return response.arrayBuffer()
}

// ---------- Taken (routers/tasks.py) ----------

export const getTasks = () => verzoek('/tasks')

export const getUpcomingTasks = () => verzoek('/tasks/upcoming')

export const createTask = (taak) =>
  verzoek('/tasks', { methode: 'POST', body: taak })

export const completeTask = (taakId, log) =>
  verzoek(`/tasks/${taakId}/done`, { methode: 'POST', body: log })

// wijzigingen: alleen wat verandert, bijv. { title } of { nextDue } (uitstellen)
export const updateTask = (taakId, wijzigingen) =>
  verzoek(`/tasks/${taakId}`, { methode: 'PATCH', body: wijzigingen })

// "Verwijderen" = archiveren; met restoreTask zet je hem terug
export const archiveTask = (taakId) =>
  verzoek(`/tasks/${taakId}`, { methode: 'DELETE' })

export const restoreTask = (taakId) =>
  verzoek(`/tasks/${taakId}/restore`, { methode: 'POST' })

// ---------- Logboek (routers/logs.py) ----------

export const getLogs = (assetId) => verzoek(`/assets/${assetId}/logs`)

// Wie er eerder onderhoud deed, vaakst gebruikt eerst (voorstellen bij "Door wie")
export const getUitvoerders = () => verzoek('/logs/uitvoerders')

// Los onderhoud vastleggen (reparatie, storing): log = { title, doneAt, performedBy, cost, notes }
export const createLog = (assetId, log) =>
  verzoek(`/assets/${assetId}/logs`, { methode: 'POST', body: log })

// Logregel achteraf corrigeren; alleen de meegestuurde velden veranderen.
// Verandert de datum van de laatste afvinking, dan rekent de backend de volgende datum opnieuw uit.
export const updateLog = (logId, wijzigingen) =>
  verzoek(`/logs/${logId}`, { methode: 'PATCH', body: wijzigingen })

// Logregel definitief verwijderen. Ook "ongedaan maken" na afvinken: was dit de laatste
// afvinking van een taak, dan zet de backend nextDue van die taak terug.
export const deleteLog = (logId) => verzoek(`/logs/${logId}`, { methode: 'DELETE' })

// ---------- Ruimtes en categorieën (routers/labels.py) ----------
// soort: 'rooms' of 'categories'. Allebei dezelfde endpoints.

export const getLabels = (soort) => verzoek(`/${soort}`)

export const createLabel = (soort, naam) =>
  verzoek(`/${soort}`, { methode: 'POST', body: { name: naam } })

// wijziging: { name } en/of { icon }. Hernoemen past ook de apparaten aan;
// een bestaande naam = samenvoegen
export const updateLabel = (soort, id, wijziging) =>
  verzoek(`/${soort}/${id}`, { methode: 'PATCH', body: wijziging })

// naarId: waar de apparaten heen gaan (bij categorieën mag het leeg: dan geen categorie)
export const deleteLabel = (soort, id, naarId = null) =>
  verzoek(`/${soort}/${id}${naarId ? `?moveTo=${naarId}` : ''}`, { methode: 'DELETE' })

// ---------- Pushmeldingen (routers/push.py) ----------

export const getPushSleutel = () => verzoek('/push/sleutel')

export const getPushAbonnementen = () => verzoek('/push/abonnementen')

// abonnement: PushSubscription.toJSON() + { apparaat }
export const aanmeldenPush = (abonnement) =>
  verzoek('/push/abonnementen', { methode: 'POST', body: abonnement })

export const afmeldenPush = (endpoint) =>
  verzoek('/push/afmelden', { methode: 'POST', body: { endpoint } })

export const testPush = () => verzoek('/push/test', { methode: 'POST' })

// ---------- Vaste lasten (routers/lasten.py) ----------

// Rekeningen waarvan je kunt betalen: [{ _id, name, last4, contractCount }]
export const getRekeningen = () => verzoek('/accounts')
export const createRekening = (rekening) => verzoek('/accounts', { methode: 'POST', body: rekening })
export const updateRekening = (id, wijzigingen) => verzoek(`/accounts/${id}`, { methode: 'PATCH', body: wijzigingen })
// Contracten van deze rekening blijven, maar zonder rekening. De cijfers bij Aangifte gaan mee weg.
export const deleteRekening = (id) => verzoek(`/accounts/${id}`, { methode: 'DELETE' })
// Stand op een datum: { date, amount }. In box 3 komt die van 1 januari en 31 december ook bij Aangifte.
export const zetStand = (id, stand) => verzoek(`/accounts/${id}/balances`, { methode: 'PUT', body: stand })
export const deleteStand = (id, datum) => verzoek(`/accounts/${id}/balances/${datum}`, { methode: 'DELETE' })
// Gaat op in de andere rekening (doelId), met contracten, standen en cijfers bij Aangifte
export const voegRekeningSamen = (id, doelId) => verzoek(`/accounts/${id}/merge`, { methode: 'POST', body: { into: doelId } })
// Alles bij elkaar: { now, accounts: [{ ..., current, balances, years }], history }. Bedragen in centen.
export const getVermogen = () => verzoek('/wealth')

// Contracten, verzekeringen en abonnementen. Bedragen in centen.
// De backend rekent mee: currentPrice, monthly (centen per maand), nextEnd, cancelBy.
export const getContracten = (inclusiefBeeindigd = false) => verzoek(`/contracts?include_archived=${inclusiefBeeindigd}`)
export const getContract = (id) => verzoek(`/contracts/${id}`)
export const createContract = (contract) => verzoek('/contracts', { methode: 'POST', body: contract })
export const updateContract = (id, wijzigingen) => verzoek(`/contracts/${id}`, { methode: 'PATCH', body: wijzigingen })
// Opgezegd of afgelopen per een datum (ISO, zonder = nu). Tot die datum telt het nog mee; blijft bewaard.
export const beeindigContract = (id, per = null) =>
  verzoek(`/contracts/${id}${per ? `?per=${encodeURIComponent(per)}` : ''}`, { methode: 'DELETE' })
export const herstelContract = (id) => verzoek(`/contracts/${id}/restore`, { methode: 'POST' })
export const deleteContractDefinitief = (id) => verzoek(`/contracts/${id}/definitief`, { methode: 'DELETE' })

// Polis of contract (PDF). Claude leest de gegevens voor het formulier, er wordt niets opgeslagen.
// → { kind, name, provider, reference, category, prices, startDate, endDate, renewal, ..., notes, page }
export function leesPolis(bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek('/contracts/lezen', { methode: 'POST', body: formulier })
}

// Document bij een contract bewaren (vervangt een eerder document). Geeft het contract terug.
export function addContractDocument(id, bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek(`/contracts/${id}/document`, { methode: 'POST', body: formulier })
}
export const deleteContractDocument = (id) => verzoek(`/contracts/${id}/document`, { methode: 'DELETE' })
// Claude leest het bewaarde document (wordt bewaard; opnieuw = nog een keer laten lezen)
export const leesContractDocument = (id, opnieuw = false) =>
  verzoek(`/contracts/${id}/document/lezen?opnieuw=${opnieuw}`, { methode: 'POST' })

export async function getContractDocumentPdf(id) {
  const response = await fetch(`${BASIS}/contracts/${id}/document`)
  if (!response.ok) throw new Error(response.status === 404 ? 'Geen document bij dit contract' : `Server gaf ${response.status}`)
  return response.arrayBuffer()
}

// ---------- Belasting (routers/belasting.py) ----------

// Jaren met posten, plus dit en vorig jaar (nieuwste eerst)
export const getBelastingjaren = () => verzoek('/tax/years')
// Posten van een jaar. Terugkerende posten van vorig jaar staan er vanzelf als "verwacht" bij.
export const getPosten = (jaar) => verzoek(`/tax/items?year=${jaar}`)
export const createPost = (post) => verzoek('/tax/items', { methode: 'POST', body: post })
export const updatePost = (id, wijzigingen) => verzoek(`/tax/items/${id}`, { methode: 'PATCH', body: wijzigingen })
// Weg met documenten. Kwam hij van vorig jaar, dan komt hij ook niet meer terug.
export const deletePost = (id) => verzoek(`/tax/items/${id}`, { methode: 'DELETE' })

// PDF of foto bij een post bewaren (een verwachte post is daarna binnen). Geeft de post terug.
export function addPostDocument(id, bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek(`/tax/items/${id}/documents`, { methode: 'POST', body: formulier })
}
export const deletePostDocument = (id, fileId) => verzoek(`/tax/items/${id}/documents/${fileId}`, { methode: 'DELETE' })
// Adres van het bestand zelf (voor <img> of om te openen; de sleutel zet de proxy erbij)
export const postDocumentUrl = (id, fileId) => `${BASIS}/tax/items/${id}/documents/${fileId}`
export async function getPostDocumentPdf(id, fileId) {
  const response = await fetch(postDocumentUrl(id, fileId))
  if (!response.ok) throw new Error(`Server gaf ${response.status}`)
  return response.arrayBuffer()
}

// Claude leest een jaaropgave, kwitantie of rekening (PDF of foto); er wordt niets opgeslagen.
// → { kind, title, counterparty, amount, date, year, periodic, notes }
export function leesStuk(bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek('/tax/lezen', { methode: 'POST', body: formulier })
}
// Claude leest een bewaard document (antwoord wordt bewaard; opnieuw = nog een keer laten lezen)
export const leesPostDocument = (id, fileId, opnieuw = false) =>
  verzoek(`/tax/items/${id}/documents/${fileId}/lezen?opnieuw=${opnieuw}`, { methode: 'POST' })

// Alles van een jaar als ZIP: per soort een map met de documenten, plus overzicht.csv
export const belastingZipUrl = (jaar) => `${BASIS}/tax/years/${jaar}/zip`

// ---------- Inkomen (routers/inkomen.py) ----------

// Loondienst met wat het in dit jaar oplevert: { year, jobs, businesses, total, net }. Bedragen in centen.
// net = schatting ({ tax, year, holiday }), of null zonder tarieven voor dat jaar.
export const getInkomen = (jaar) => verzoek(`/income?year=${jaar}`)
// baan: { employer, startDate, notes, term: { since, salary, per, ... } }
export const createBaan = (baan) => verzoek('/jobs', { methode: 'POST', body: baan })
export const updateBaan = (id, wijzigingen) => verzoek(`/jobs/${id}`, { methode: 'PATCH', body: wijzigingen })
// Echt weg, met alle contracten en documenten
export const deleteBaan = (id) => verzoek(`/jobs/${id}`, { methode: 'DELETE' })

// Contracten van een baan, elk met een ingangsdatum. Alle drie geven de baan terug.
export const createLoonContract = (baanId, contract) => verzoek(`/jobs/${baanId}/terms`, { methode: 'POST', body: contract })
export const updateLoonContract = (baanId, id, contract) => verzoek(`/jobs/${baanId}/terms/${id}`, { methode: 'PUT', body: contract })
export const deleteLoonContract = (baanId, id) => verzoek(`/jobs/${baanId}/terms/${id}`, { methode: 'DELETE' })

// Claude leest een arbeidscontract (PDF) voor het formulier; er wordt niets opgeslagen.
export function leesArbeidscontract(bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek('/jobs/lezen', { methode: 'POST', body: formulier })
}
export function addLoonDocument(baanId, id, bestand) {
  const formulier = new FormData()
  formulier.append('bestand', bestand)
  return verzoek(`/jobs/${baanId}/terms/${id}/document`, { methode: 'POST', body: formulier })
}
export async function getLoonDocumentPdf(baanId, id) {
  const response = await fetch(`${BASIS}/jobs/${baanId}/terms/${id}/document`)
  if (!response.ok) throw new Error(response.status === 404 ? 'Geen document bij dit contract' : `Server gaf ${response.status}`)
  return response.arrayBuffer()
}

// ---------- Eigen onderneming (ZZP) ----------
// Losse ontvangsten en kosten op datum. Alles geeft de onderneming terug, met de cijfers van dit jaar.
// bedrijf: { name, form, kvk, kor, notes }; boeking: { kind: 'revenue' | 'cost', date, amount, description }
export const createBedrijf = (bedrijf) => verzoek('/businesses', { methode: 'POST', body: bedrijf })
export const updateBedrijf = (id, wijzigingen) => verzoek(`/businesses/${id}`, { methode: 'PATCH', body: wijzigingen })
export const deleteBedrijf = (id) => verzoek(`/businesses/${id}`, { methode: 'DELETE' })
export const createBoeking = (bedrijfId, boeking) => verzoek(`/businesses/${bedrijfId}/entries`, { methode: 'POST', body: boeking })
export const updateBoeking = (bedrijfId, id, boeking) => verzoek(`/businesses/${bedrijfId}/entries/${id}`, { methode: 'PUT', body: boeking })
export const deleteBoeking = (bedrijfId, id) => verzoek(`/businesses/${bedrijfId}/entries/${id}`, { methode: 'DELETE' })
