import { useEffect, useRef, useState } from 'react'
import { EllipsisHorizontalIcon } from '@heroicons/react/20/solid'
import './Popmenu.css'

// Klein menu achter een ⋯-knop.
// items: [{ label, icoon?, onKies?, binnenkort? }]
// tekst + knopIcoon: een gewone knop met tekst in plaats van ⋯ (bijv. "Toevoegen" met een keuze)
// Sluit bij een klik ernaast of met Escape.
// klasse: andere stijl voor de knop
function Popmenu({ label = 'Meer acties', items, tekst, klasse, knopIcoon: KnopIcoon = EllipsisHorizontalIcon }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function buiten(e) {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    function toets(e) {
      if (e.key !== 'Escape') return
      e.stopPropagation() // alleen het menu dicht, niet ook het venster waar het in staat
      setOpen(false)
    }
    document.addEventListener('pointerdown', buiten)
    document.addEventListener('keydown', toets, true)
    return () => {
      document.removeEventListener('pointerdown', buiten)
      document.removeEventListener('keydown', toets, true)
    }
  }, [open])

  return (
    <div className="popmenu" ref={ref}>
      <button
        type="button"
        className={klasse ?? (tekst ? 'btn btn--stil' : 'btn btn--stil btn--icoon popmenu__knop')}
        aria-label={tekst ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <KnopIcoon aria-hidden />
        {tekst}
      </button>
      {open && (
        <div className="popmenu__lijst" role="menu">
          {items.map(({ label: tekst, icoon: Icoon, onKies, binnenkort }) => (
            <button
              key={tekst}
              type="button"
              role="menuitem"
              className="popmenu__item"
              disabled={binnenkort}
              onClick={() => {
                setOpen(false)
                onKies?.()
              }}
            >
              {Icoon && <Icoon aria-hidden />}
              <span>{tekst}</span>
              {binnenkort && <span className="binnenkort">Binnenkort</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default Popmenu
