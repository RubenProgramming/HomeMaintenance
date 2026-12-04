import { useEffect, useState } from 'react'
import { aanmeldenPush, afmeldenPush, getPushSleutel } from '../api'
import { alsAppGeopend, apparaatNaam, base64NaarBytes, isIphone, pushOndersteund } from '../utils/push'

// Pushmeldingen op dit apparaat aan- en uitzetten.
//
// status:
// - 'laden'             nog aan het kijken
// - 'niet-ondersteund'  deze browser kan geen pushmeldingen
// - 'beginscherm'       iPhone in Safari: eerst "Zet op beginscherm", dan daar openen
// - 'geweigerd'         je hebt meldingen voor deze site geblokkeerd (alleen terug te zetten in de browser)
// - 'uit' / 'aan'

// navigator.serviceWorker.ready wacht eindeloos als de service worker niet start; niet langer dan 8 s
function serviceWorkerKlaar() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, nee) => setTimeout(() => nee(new Error('Service worker start niet')), 8000)),
  ])
}

// Wat meteen bekend is, zonder te wachten op de service worker
function beginStatus() {
  if (!pushOndersteund()) {
    // Een iPhone kan het wel, maar alleen vanuit de app op het beginscherm
    return isIphone() && !alsAppGeopend() ? 'beginscherm' : 'niet-ondersteund'
  }
  return Notification.permission === 'denied' ? 'geweigerd' : 'laden'
}

export function usePush() {
  const [status, setStatus] = useState(beginStatus)
  const [bezig, setBezig] = useState(false)

  // Of er al een abonnement is, weet alleen de service worker; dat duurt even
  useEffect(() => {
    if (beginStatus() !== 'laden') return
    let actief = true
    serviceWorkerKlaar()
      .then((registratie) => registratie.pushManager.getSubscription())
      .then((abonnement) => actief && setStatus(abonnement ? 'aan' : 'uit'))
      .catch(() => actief && setStatus('niet-ondersteund'))
    return () => {
      actief = false
    }
  }, [])

  // Moet direct na een tik gebeuren: browsers vragen alleen toestemming na een actie van jou
  async function aanzetten() {
    setBezig(true)
    try {
      const toestemming = await Notification.requestPermission()
      if (toestemming !== 'granted') {
        setStatus(toestemming === 'denied' ? 'geweigerd' : 'uit')
        return
      }
      const registratie = await serviceWorkerKlaar()
      const { publicKey } = await getPushSleutel()
      const abonnement = await registratie.pushManager.subscribe({
        userVisibleOnly: true, // verplicht: elk pushbericht wordt ook echt als melding getoond
        applicationServerKey: base64NaarBytes(publicKey),
      })
      await aanmeldenPush({ ...abonnement.toJSON(), apparaat: apparaatNaam() })
      setStatus('aan')
    } finally {
      setBezig(false)
    }
  }

  async function uitzetten() {
    setBezig(true)
    try {
      const registratie = await serviceWorkerKlaar()
      const abonnement = await registratie.pushManager.getSubscription()
      if (abonnement) {
        await afmeldenPush(abonnement.endpoint)
        await abonnement.unsubscribe()
      }
      setStatus('uit')
    } finally {
      setBezig(false)
    }
  }

  return { status, bezig, aanzetten, uitzetten }
}
