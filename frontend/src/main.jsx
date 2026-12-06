import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/figtree'
import '@fontsource-variable/fraunces/opsz.css'
import './ui/tokens.css'
import './ui/basis.css'
import App from './App.jsx'

// BrowserRouter laat React de URL in de adresbalk lezen en veranderen,
// zonder dat de pagina opnieuw van de server geladen wordt.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

// Service worker aanmelden: nodig voor pushmeldingen (zie public/sw.js en utils/push.js)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker niet geregistreerd:', err))
  })
}
