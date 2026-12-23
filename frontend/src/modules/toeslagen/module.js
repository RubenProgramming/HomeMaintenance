import { lui } from '../lui'

export default {
  naam: 'toeslagen',
  routes: [{ pad: '/financien/toeslagen', Pagina: lui(() => import('./Toeslagen')) }],
}
