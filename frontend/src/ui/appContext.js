import { createContext } from 'react'

// Gedeeld door AppShell met alle pagina's:
// - versie: telt op als er ergens iets is toegevoegd (bijv. via de rondgang-sheet).
//   Pagina's geven hem mee als sleutel aan useApi, dan laden ze vanzelf opnieuw.
// - ververs(): versie ophogen
// - openToevoegen(): de "+": kiezen tussen apparaten of een taak toevoegen
export const AppContext = createContext({ versie: 0, ververs: () => {}, openToevoegen: () => {} })
