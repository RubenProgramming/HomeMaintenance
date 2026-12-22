import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

// Welke pagina op welke stap in de geschiedenis staat (React Router nummert de stappen met idx)
const paginas = []
const stap = () => window.history.state?.idx ?? 0

// Is adres de pagina waar je net vandaan kwam? Zonder ? in het adres telt alleen het pad.
export function vorigePagina(adres) {
  const vorige = paginas[stap() - 1]
  return Boolean(vorige) && (adres.includes('?') ? vorige === adres : vorige.split('?')[0] === adres)
}

// Een nieuwe pagina begint bovenaan; met de terugknop kom je weer uit waar je was.
// (Alleen een ander jaar of een andere indeling kiezen laat de pagina staan.)
export function useScrollPlek() {
  const { key, pathname, search } = useLocation()
  const soort = useNavigationType()
  const plekken = useRef({})
  const nu = useRef({ key, pathname })

  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    const onthoud = () => {
      plekken.current[nu.current.key] = window.scrollY
    }
    window.addEventListener('scroll', onthoud, { passive: true })
    return () => window.removeEventListener('scroll', onthoud)
  }, [])

  useLayoutEffect(() => {
    paginas[stap()] = pathname + search
  }, [key, pathname, search])

  useLayoutEffect(() => {
    const vorige = nu.current
    nu.current = { key, pathname }
    if (vorige.pathname === pathname) return
    window.scrollTo(0, soort === 'POP' ? (plekken.current[key] ?? 0) : 0)
  }, [key, pathname, soort])
}
