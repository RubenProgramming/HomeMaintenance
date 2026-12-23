import { lui } from '../lui'

const pagina = () => import('./Inkomen')

export default {
  naam: 'inkomen',
  routes: [
    { pad: '/financien/inkomen', Pagina: lui(pagina) },
    { pad: '/financien/inkomen/zzp/:id', Pagina: lui(pagina, 'Zzp') },
    { pad: '/financien/inkomen/:id', Pagina: lui(pagina, 'Werkgever') },
  ],
}
