import { useEffect, useId, useRef, useState } from 'react'
import { InformationCircleIcon } from '@heroicons/react/20/solid'
import './Info.css'

// Een i-icoontje met uitleg erachter, zodat de pagina zelf rustig blijft.
// Tik om te tonen; tik ernaast of Escape om te sluiten. Mag ook in een <label> staan
// (de klik opent dan alleen de uitleg, niet het invoerveld).
function Info({ children, label = 'Uitleg' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const id = useId()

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
        className="info__knop"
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
        <span id={id} role="note" className="info__tekst">
          {children}
        </span>
      )}
    </span>
  )
}

export default Info
