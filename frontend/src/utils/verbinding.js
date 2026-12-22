// Wat je leest als het ophalen of opslaan misgaat, en of de app nu verbinding heeft.

export const OFFLINE = 'Je hebt geen internet.'
export const GEEN_ANTWOORD = 'De app krijgt geen antwoord. Misschien ben je uitgelogd of is de server even weg.'

// Het verzoek kwam niet aan (fetch zelf mislukte). Online kan dat ook betekenen dat de inlog van
// Cloudflare Access verlopen is: die stuurt een verzoek door naar de inlogpagina.
export const geenVerbinding = () => (navigator.onLine === false ? OFFLINE : GEEN_ANTWOORD)

// De server gaf een foutcode. detail: wat FastAPI meestuurt: een zin van onszelf, een lijst met
// afgekeurde velden, of niets (geen JSON).
export function foutTekst(status, detail) {
  if (typeof detail === 'string' && detail !== 'Not Found') return detail
  if (Array.isArray(detail)) {
    // Eigen controles beginnen met "Value error, "; de rest is Engels en technisch
    const eigen = detail.filter((d) => d.msg?.startsWith('Value error, ')).map((d) => d.msg.slice(13))
    return eigen.length ? eigen.join(' ') : 'Niet alles is goed ingevuld. Kijk de velden nog een keer na.'
  }
  if (status === 404) return 'Dit bestaat niet meer.'
  if (status === 413) return 'Dit bestand is te groot.'
  if (status >= 500) return 'De server heeft een storing. Probeer het zo nog eens.'
  return `Er ging iets mis (code ${status}).`
}

// Nog een keer proberen. Krijgt de app geen antwoord terwijl er wel internet is, dan de hele pagina
// opnieuw: alleen dan kom je langs de inlogpagina.
export function probeerOpnieuw(melding, ophalen) {
  if (melding === GEEN_ANTWOORD && navigator.onLine !== false) window.location.reload()
  else ophalen()
}

// ---------- Verversen mislukt terwijl er nog oude gegevens staan ----------
// useApi meldt het hier; AppShell toont dan een balk (useSyncExternalStore).
let storing = null
const luisteraars = new Set()

export function zetStoring(melding) {
  if (melding === storing) return
  storing = melding
  luisteraars.forEach((l) => l())
}
export const leesStoring = () => storing
export function volgStoring(luisteraar) {
  luisteraars.add(luisteraar)
  return () => luisteraars.delete(luisteraar)
}
