import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { XMarkIcon } from '@heroicons/react/24/outline'
import './Sheet.css'

const SLUIT_DUUR = 200 // ms, gelijk aan de uit-animatie in Sheet.css
const MOBIEL = '(max-width: 767px)'
const isMobiel = () => window.matchMedia(MOBIEL).matches
// Aanraakscherm: dan niet zelf een veld focussen, anders schiet het toetsenbord meteen open
// en zie je de helft van het formulier niet.
const isAanraak = () => window.matchMedia('(pointer: coarse)').matches

// ---------- Scroll-slot ----------
// Hoeveel sheets er nu open zijn. Zolang dat er één of meer zijn, scrolt de pagina erachter niet.
// Een teller in plaats van "vorige waarde onthouden": sheets kunnen elkaar overlappen (de ene
// schuift nog weg terwijl de volgende al opent), en dan zette de laatste de pagina op slot.
let openSheets = 0
function zetScrollSlot() {
  document.body.style.overflow = openSheets > 0 ? 'hidden' : ''
}

// ---------- Terug-knop ----------
// De terug-knop (Android, of terugvegen) sluit eerst de bovenste sheet, in plaats van de pagina
// te verlaten. Zolang er een sheet open is staat er één extra stap in de geschiedenis (zelfde
// adres, met __sheet in de state). Terug haalt die stap weg en sluit de bovenste sheet.
const stapel = [] // sluit-functies van de open sheets, bovenste als laatste
let negeerPop = 0 // pops die we zelf veroorzaken (history.back na sluiten met ×)

const heeftEigenStap = () => window.history.state?.__sheet === true
function voegStapToe() {
  if (!heeftEigenStap()) window.history.pushState({ ...window.history.state, __sheet: true }, '')
}
// Na sluiten (met × of opslaan): de extra stap weer weghalen, tenzij er alweer een sheet open is.
// Even wachten: bij het wisselen van sheet gaat de ene dicht en de volgende open in één render.
function ruimStapOp() {
  setTimeout(() => {
    if (stapel.length === 0 && heeftEigenStap()) {
      negeerPop += 1
      window.history.back()
    }
  }, 0)
}
function opTerug() {
  if (negeerPop > 0) {
    negeerPop -= 1
    return
  }
  if (stapel.length > 0) {
    stapel.at(-1)('terug')
    if (stapel.length > 0) voegStapToe() // er ligt nog een sheet onder: die heeft ook een stap nodig
  } else if (heeftEigenStap()) {
    // Overgebleven stap (er werd vanuit een sheet naar een andere pagina gegaan): overslaan
    window.history.back()
  }
}
window.addEventListener('popstate', opTerug)

// Formulierlaag: op desktop een paneel dat van rechts inschuift,
// op mobiel een sheet die van onderen omhoog komt (omlaag vegen = sluiten).
// - titel, onSluit: verplicht
// - vol: op mobiel bijna schermvullend (voor langere sessies, zoals de rondgang)
// - breed: op desktop een breder paneel (om een handleiding te lezen)
// - klein: op desktop een venster in het midden (voor een korte vraag)
// - voet: knoppen onderin (blijven staan als de inhoud scrolt)
// - focusVeld: eerste veld focussen bij openen (alleen met muis/toetsenbord; uit als er eerst iets te kiezen is)
// - children: inhoud, of een functie ({ sluit }) => inhoud, om na opslaan netjes te sluiten
function Sheet({ titel, onSluit, vol = false, breed = false, klein = false, focusVeld = true, voet, children }) {
  const [sluitend, setSluitend] = useState(false)
  const [toetsenbord, setToetsenbord] = useState(false)
  const laag = useRef(null)
  const achtergrond = useRef(null)
  const paneel = useRef(null)
  const inhoud = useRef(null)
  const onSluitRef = useRef(onSluit)
  useEffect(() => {
    onSluitRef.current = onSluit
  })

  // Eerst de uit-animatie, dan pas echt weg.
  // reden 'terug': gesloten met de terug-knop, de geschiedenisstap is dan al weg.
  const [sluitFn] = useState(() => {
    let gesloten = false
    const fn = (reden) => {
      if (gesloten) return
      gesloten = true
      const i = stapel.indexOf(fn)
      if (i >= 0) stapel.splice(i, 1)
      if (reden !== 'terug') ruimStapOp()
      setSluitend(true)
      setTimeout(() => onSluitRef.current(), SLUIT_DUUR)
    }
    return fn
  })
  const sluit = () => sluitFn()

  // Openen: scroll-slot, Escape, terug-knop en focus
  useEffect(() => {
    const eigenSluit = sluitFn
    function toets(e) {
      if (e.key === 'Escape' && stapel.at(-1) === eigenSluit) eigenSluit()
    }
    document.addEventListener('keydown', toets)
    openSheets += 1
    zetScrollSlot()
    stapel.push(eigenSluit)
    voegStapToe()

    const eerste = focusVeld && !isAanraak() ? paneel.current?.querySelector('input, select, textarea') : null
    ;(eerste ?? paneel.current)?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', toets)
      openSheets -= 1
      zetScrollSlot()
      // Weg zonder sluit() (bijv. naar een andere pagina of een andere sheet): toch opruimen
      const i = stapel.indexOf(eigenSluit)
      if (i >= 0) {
        stapel.splice(i, 1)
        ruimStapOp()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- alleen bij openen
  }, [])

  // Toetsenbord (mobiel): de laag volgt het zichtbare deel van het scherm, zodat de sheet
  // boven het toetsenbord staat en de knoppen onderin te zien blijven. Het veld waarin je
  // typt scrolt in beeld.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    function pas() {
      const el = laag.current
      if (!el) return
      if (!isMobiel()) {
        el.style.top = el.style.height = ''
        return
      }
      el.style.top = `${vv.offsetTop}px`
      el.style.height = `${vv.height}px`
      const open = window.innerHeight - vv.height > 120
      setToetsenbord(open)
      if (open) toonVeld(document.activeElement)
    }
    function toonVeld(veld) {
      const bak = inhoud.current
      if (!bak || !bak.contains(veld) || !veld.matches('input, select, textarea')) return
      const v = veld.getBoundingClientRect()
      const b = bak.getBoundingClientRect()
      if (v.top < b.top + 8 || v.bottom > b.bottom - 8) {
        bak.scrollBy({ top: v.top - b.top - b.height / 3, behavior: 'smooth' })
      }
    }
    // Ook bij focus zonder dat de hoogte verandert (toetsenbord stond al open, ander veld)
    function opFocus(e) {
      setTimeout(() => toonVeld(e.target), 300)
    }
    const bak = inhoud.current
    vv.addEventListener('resize', pas)
    vv.addEventListener('scroll', pas)
    bak?.addEventListener('focusin', opFocus)
    pas()
    return () => {
      vv.removeEventListener('resize', pas)
      vv.removeEventListener('scroll', pas)
      bak?.removeEventListener('focusin', opFocus)
    }
  }, [])

  // Omlaag vegen om te sluiten (mobiel). Werkt op de greep en de kop, en op de inhoud
  // als die helemaal bovenaan staat (anders scrol je gewoon).
  useEffect(() => {
    const el = paneel.current
    let veeg = null
    function begin(e) {
      if (!isMobiel() || e.touches.length !== 1) return
      const t = e.touches[0]
      const inInhoud = inhoud.current?.contains(e.target)
      if (inInhoud && inhoud.current.scrollTop > 0) return
      veeg = { y: t.clientY, x: t.clientX, tijd: Date.now(), bezig: false, inInhoud }
    }
    function beweeg(e) {
      if (!veeg) return
      const t = e.touches[0]
      const dy = t.clientY - veeg.y
      const dx = t.clientX - veeg.x
      if (!veeg.bezig) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return
        // Omhoog of opzij: geen veeg, gewoon scrollen
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || (veeg.inInhoud && inhoud.current.scrollTop > 0)) {
          veeg = null
          return
        }
        veeg.bezig = true
        el.style.transition = 'none'
        el.style.animation = 'none' // een nog lopende open-animatie mag het slepen niet overschrijven
        document.activeElement?.blur?.() // toetsenbord weg tijdens het vegen
      }
      e.preventDefault() // niet tegelijk scrollen of de pagina laten verschuiven
      const y = Math.max(0, dy)
      veeg.afstand = y
      el.style.transform = `translateY(${y}px)`
      if (achtergrond.current) achtergrond.current.style.opacity = String(Math.max(0, 1 - y / el.offsetHeight))
    }
    function einde() {
      if (!veeg) return
      const v = veeg
      veeg = null
      if (!v.bezig) return
      const y = v.afstand ?? 0
      const snelheid = y / Math.max(1, Date.now() - v.tijd) // px per ms
      if (y > el.offsetHeight * 0.3 || (snelheid > 0.5 && y > 40)) {
        el.style.animation = '' // uit-animatie gaat verder vanaf de huidige plek
        sluitFn()
      } else {
        el.style.transition = `transform var(--duur) var(--curve)`
        el.style.transform = ''
        if (achtergrond.current) achtergrond.current.style.opacity = ''
      }
    }
    el.addEventListener('touchstart', begin, { passive: true })
    el.addEventListener('touchmove', beweeg, { passive: false })
    el.addEventListener('touchend', einde)
    el.addEventListener('touchcancel', einde)
    return () => {
      el.removeEventListener('touchstart', begin)
      el.removeEventListener('touchmove', beweeg)
      el.removeEventListener('touchend', einde)
      el.removeEventListener('touchcancel', einde)
    }
  }, [sluitFn])

  const klassen = ['sheet', sluitend && 'sheet--sluitend', toetsenbord && 'sheet--toetsenbord'].filter(Boolean).join(' ')

  return createPortal(
    <div ref={laag} className={klassen}>
      <div ref={achtergrond} className="sheet__achtergrond" onClick={sluit} />
      <section
        ref={paneel}
        className={`sheet__paneel ${vol ? 'sheet__paneel--vol' : ''} ${breed ? 'sheet__paneel--breed' : ''} ${klein ? 'sheet__paneel--klein' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={titel}
        tabIndex={-1}
      >
        <span className="sheet__greep" aria-hidden />
        <header className="sheet__kop">
          <h2>{titel}</h2>
          <button type="button" className="btn btn--stil btn--icoon" onClick={sluit} aria-label="Sluiten">
            <XMarkIcon aria-hidden />
          </button>
        </header>
        <div ref={inhoud} className="sheet__inhoud">
          {typeof children === 'function' ? children({ sluit }) : children}
        </div>
        {voet && <footer className="sheet__voet">{typeof voet === 'function' ? voet({ sluit }) : voet}</footer>}
      </section>
    </div>,
    document.body,
  )
}

export default Sheet
