import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { InformationCircleIcon } from '@heroicons/react/20/solid'
import './Info.css'

// Een i-icoontje met uitleg erachter, zodat de pagina zelf rustig blijft.
// Tik om te tonen; tik ernaast of Escape om te sluiten. Mag ook in een <label> staan
// (de klik opent dan alleen de uitleg, niet het invoerveld).
function Info({ children, label = 'Uitleg' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const id = useId()
  const tekst = useRef(null)

  // Staat het icoontje rechts op het scherm, dan schuift de uitleg naar links zodat hij erin past
  useLayoutEffect(() => {
    if (!open) return
    const teVer = tekst.current.getBoundingClientRect().right - (document.documentElement.clientWidth - 16)
    if (teVer > 0) tekst.current.style.marginLeft = `${-teVer}px`
  }, [open])

  useEffect(() => {
    if (!open) return
    const ernaast = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    const toets = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', ernaast)
    document.addEventListener('keydown', toets)
    return () => {
      document.removeEventListener('pointerdown', ernaast)
      document.removeEventListener('keydown', toets)
    }
  }, [open])

  return (
    <span className="info" ref={ref}>
      <button
        type="button"
        className="info__knop tikruim"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((o) => !o)
        }}
      >
        <InformationCircleIcon aria-hidden />
      </button>
      {open && (
        <span ref={tekst} id={id} role="note" className="info__tekst">
          {children}
        </span>
      )}
    </span>
  )
}

export default Info
