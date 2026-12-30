import { lui } from '../lui'

const pagina = () => import('./Lijstjes')

export default {
  naam: 'lijstjes',
  routes: [
    { pad: '/lijstjes', Pagina: lui(pagina) },
    { pad: '/lijstjes/:id', Pagina: lui(pagina, 'LijstPagina') },
  ],
}
