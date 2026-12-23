import { lui } from '../lui'

const pagina = () => import('./Vermogen')

export default {
  naam: 'vermogen',
  routes: [
    { pad: '/financien/vermogen', Pagina: lui(pagina) },
    { pad: '/financien/vermogen/:groep', Pagina: lui(pagina, 'VermogenGroep') },
    { pad: '/financien/rekening/:id', Pagina: lui(pagina, 'Rekening') },
  ],
}
