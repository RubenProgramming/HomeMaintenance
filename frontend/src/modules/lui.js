import { lazy } from 'react'

// Een pagina pas laden als je hem opent. naam: welke export, als het niet de standaard is.
export const lui = (laad, naam = 'default') => lazy(() => laad().then((m) => ({ default: m[naam] })))
