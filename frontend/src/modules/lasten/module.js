import { lui } from '../lui'

const pagina = () => import('./VasteLasten')

export default {
  naam: 'lasten',
  routes: [
    { pad: '/financien/lasten', Pagina: lui(pagina) },
    { pad: '/financien/lasten/:id', Pagina: lui(pagina, 'Contract') },
  ],
  verhuisd: { '/lasten': '/financien/lasten' },
}
