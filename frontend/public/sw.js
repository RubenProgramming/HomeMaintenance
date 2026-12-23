// Service worker: draait op de achtergrond, ook als de app dicht is.
// Hij doet hier maar twee dingen:
// 1. een pushbericht van de backend (backend/kern/meldingen.py) tonen als melding
// 2. bij een tik op de melding de app openen op de juiste pagina
// Geen offline-cache: de app werkt met actuele gegevens van de server.

self.addEventListener('install', () => self.skipWaiting()) // nieuwe versie meteen gebruiken
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let bericht = {}
  try {
    bericht = event.data ? event.data.json() : {}
  } catch {
    bericht = { tekst: event.data?.text() }
  }

  event.waitUntil(
    self.registration.showNotification(bericht.titel || 'Onderhoud', {
      body: bericht.tekst || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png', // klein wit icoon in de Android-statusbalk
      tag: bericht.tag, // zelfde tag = vervangt de vorige melding in plaats van op te stapelen
      data: { url: bericht.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href

  event.waitUntil(
    (async () => {
      // Staat de app al open? Dan die naar voren halen in plaats van een tweede te openen
      const vensters = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const venster of vensters) {
        if (venster.url.startsWith(self.location.origin)) {
          await venster.focus()
          return venster.navigate(url)
        }
      }
      return self.clients.openWindow(url)
    })(),
  )
})
