// Alle communicatie met de backend gaat via dit bestand. Hier staan het ophalen zelf en de aanroepen
// van de kern (labels, meldingen, back-up); elke module heeft zijn eigen aanroepen in
// modules/<naam>/api.js. Elke functie hoort bij precies één endpoint.
// Pagina's roepen deze functies aan en hoeven zelf niets van URL's te weten.

import { foutTekst, geenVerbinding } from './utils/verbinding'

export const BASIS = '/api' // zie de proxy in vite.config.js

export async function verzoek(pad, { methode = 'GET', body } = {}) {
  // FormData (bestand uploaden): de browser zet zelf het juiste Content-Type
  const formulier = body instanceof FormData
  const response = await haal(BASIS + pad, {
    method: methode,
    headers: body && !formulier ? { 'Content-Type': 'application/json' } : undefined,
    body: formulier ? body : body ? JSON.stringify(body) : undefined,
  })

  // 204 No Content (bijv. bij archiveren) heeft geen body
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    throw new Error(geenVerbinding()) // geen JSON maar bijvoorbeeld een inlogpagina
  }
}

// Een PDF ophalen, voor de lezer in de app
export const haalPdf = (adres) => haal(adres).then((response) => response.arrayBuffer())

// fetch met foutmeldingen die je kunt lezen (utils/verbinding.js)
export async function haal(adres, opties) {
  let response
  try {
    response = await fetch(adres, opties)
  } catch {
    throw new Error(geenVerbinding())
  }
  if (response.ok) return response
  // FastAPI stuurt fouten terug als { "detail": "..." }; een storing ervoor geeft geen JSON
  const fout = await response.json().catch(() => null)
  throw new Error(foutTekst(response.status, fout?.detail))
}

// ---------- Ruimtes en categorieën ----------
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

// ---------- Pushmeldingen ----------

export const getPushSleutel = () => verzoek('/push/sleutel')

export const getPushAbonnementen = () => verzoek('/push/abonnementen')

// abonnement: PushSubscription.toJSON() + { apparaat }
export const aanmeldenPush = (abonnement) =>
  verzoek('/push/abonnementen', { methode: 'POST', body: abonnement })

export const afmeldenPush = (endpoint) =>
  verzoek('/push/afmelden', { methode: 'POST', body: { endpoint } })

export const testPush = () => verzoek('/push/test', { methode: 'POST' })

// ---------- Widget ----------

// → { createdAt, rights }: createdAt is leeg als er geen widget is; rights: 'onderhoud', 'lijstjes'
export const getWidget = () => verzoek('/widget-code')
// → { code, address }: de code krijg je alleen nu te zien, en de vorige werkt niet meer
export const maakWidget = () => verzoek('/widget-code', { methode: 'POST' })
export const trekWidgetIn = () => verzoek('/widget-code', { methode: 'DELETE' })

// ---------- Huishouden ----------

// → { signIn, canEnable, members: [{ _id, name, email, me }], invites: [{ _id, expiresAt }] }
export const getHuishouden = () => verzoek('/household')
export const zetInloggenAan = () => verzoek('/household/sign-in', { methode: 'POST' })
export const updateMijnNaam = (naam) => verzoek('/household/me', { methode: 'PATCH', body: { name: naam } })
// → { _id, expiresAt, code }: de code krijg je alleen nu te zien
export const maakUitnodiging = () => verzoek('/household/invites', { methode: 'POST' })
export const trekUitnodigingIn = (id) => verzoek(`/household/invites/${id}`, { methode: 'DELETE' })
// → { members: [naam], mine, expiresAt }
export const getUitnodiging = (code) => verzoek(`/household/join/${encodeURIComponent(code)}`)
export const neemUitnodigingAan = (code) => verzoek(`/household/join/${encodeURIComponent(code)}`, { methode: 'POST' })
// apparaten: 'both' (iedereen houdt ze), 'stay' (blijven bij de ander) of 'take' (gaan met jou mee)
export const verlaatHuishouden = (apparaten) => verzoek('/household/leave', { methode: 'POST', body: { home: apparaten } })

// Wie er in huis wonen: [{ _id, name, kind: 'adult' | 'child', birthDate, me, member }]. Wijzigen geeft de nieuwe lijst.
export const getPersonen = () => verzoek('/people')
export const createPersoon = (persoon) => verzoek('/people', { methode: 'POST', body: persoon })
export const updatePersoon = (id, persoon) => verzoek(`/people/${id}`, { methode: 'PUT', body: persoon })
export const deletePersoon = (id) => verzoek(`/people/${id}`, { methode: 'DELETE' })

// Iets van je geld delen met je huishouden, of weer voor jezelf houden (alleen wat van jou is).
// soort: 'contracts', 'accounts', 'jobs', 'businesses' of 'lists'
export const zetGedeeld = (soort, id, gedeeld) =>
  verzoek(`/${soort}/${id}/shared`, { methode: 'PUT', body: { shared: gedeeld } })

// ---------- Back-up ----------

// Alles in één zip. Met een grote verzameling documenten duurt dit even.
export const getBackup = () => haal(`${BASIS}/backup`).then((response) => response.blob()).catch((fout) => {
  // De verbinding viel weg tijdens het downloaden: dat meldt de browser in het Engels
  throw fout instanceof TypeError ? new Error(geenVerbinding()) : fout
})
export const getLaatsteBackup = () => verzoek('/backup/laatste')
