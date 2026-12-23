// Hulpfuncties voor pushmeldingen in de browser. De backend-kant staat in backend/kern/meldingen.py,
// het tonen van de melding in public/sw.js.

export function pushOndersteund() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function isIphone() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
}

// Geopend vanaf het beginscherm (als app), niet in een gewoon browsertabblad
export function alsAppGeopend() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
}

// Een herkenbare naam voor de lijst in Instellingen, bijv. "iPhone" of "Android · Chrome"
export function apparaatNaam() {
  const ua = navigator.userAgent
  const toestel = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Apparaat'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari' : null
  return browser ? `${toestel} · ${browser}` : toestel
}

// De publieke sleutel komt als base64url-tekst; de browser wil hem als bytes
export function base64NaarBytes(tekst) {
  const opgevuld = (tekst + '='.repeat((4 - (tekst.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(opgevuld), (teken) => teken.charCodeAt(0))
}
