import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

// Een nieuwe pagina begint bovenaan; met de terugknop kom je weer uit waar je was.
// (Alleen een ander jaar of een andere indeling kiezen laat de pagina staan.)
export function useScrollPlek() {
  const { key, pathname } = useLocation()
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
    const vorige = nu.current
    nu.current = { key, pathname }
    if (vorige.pathname === pathname) return
    window.scrollTo(0, soort === 'POP' ? (plekken.current[key] ?? 0) : 0)
  }, [key, pathname, soort])
}
