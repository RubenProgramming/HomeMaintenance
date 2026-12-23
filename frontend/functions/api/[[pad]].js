// Cloudflare Pages Function: alles wat de frontend naar /api/... stuurt, komt hier binnen
// en gaat door naar de backend op Cloud Run. Lokaal doet de proxy in vite.config.js hetzelfde.
//
// Waarom zo en niet rechtstreeks vanuit de browser naar Cloud Run?
// - Cloudflare Access (inloggen) staat vóór dit adres, dus alleen jij komt hier.
// - Hier voegen we de geheime sleutel toe; die komt nooit in de browser terecht.
// - Frontend en API op hetzelfde adres: geen CORS-gedoe.
//
// Instellen in Cloudflare Pages → Settings → Variables and Secrets:
// - BACKEND_URL: het adres van de backend op Cloud Run, bijv. https://onderhoud-backend-xxxx.europe-west1.run.app
// - APP_SLEUTEL: dezelfde geheime sleutel als op Cloud Run (als "Secret")
//
// [[pad]] in de bestandsnaam = "alles onder /api/", bijv. /api/tasks/123/done.

export async function onRequest({ request, env }) {
  // Duidelijke melding in plaats van een crash (Cloudflare "error 1101") als er iets niet is ingesteld
  if (!env.APP_SLEUTEL) return fout('APP_SLEUTEL is niet ingesteld in Cloudflare Pages')
  let basis
  try {
    basis = new URL(env.BACKEND_URL)
  } catch {
    return fout('BACKEND_URL ontbreekt of is geen volledig adres (begint het met https://?)')
  }

  const url = new URL(request.url)
  const doel = new URL(url.pathname.replace(/^\/api/, '') + url.search, basis)

  const headers = new Headers(request.headers)
  headers.set('X-App-Sleutel', env.APP_SLEUTEL)
  // Het bewijs van Cloudflare Access: wie er is ingelogd. De backend controleert de handtekening
  // (backend/kern/wie.py). Altijd zelf zetten of weghalen, nooit overnemen wat de browser stuurt.
  const bewijs = request.headers.get('Cf-Access-Jwt-Assertion')
  if (bewijs) headers.set('X-Access-Token', bewijs)
  else headers.delete('X-Access-Token')
  // De inlog-cookie van Cloudflare Access hoeft de backend niet te zien
  headers.delete('cookie')
  headers.delete('host')

  try {
    return await fetch(doel, {
      method: request.method,
      headers,
      // Body eerst helemaal inlezen: JSON-berichtjes, of een PDF (handleiding, max 30 MB)
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      redirect: 'manual',
    })
  } catch {
    return fout(`Backend niet bereikbaar op ${basis.origin}`, 502)
  }
}

// Zelfde vorm als FastAPI-fouten ({ detail }), zodat de app de melding gewoon toont
function fout(detail, status = 500) {
  return new Response(JSON.stringify({ detail }), { status, headers: { 'Content-Type': 'application/json' } })
}
