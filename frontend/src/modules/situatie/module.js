import { lui } from '../lui'

export default {
  naam: 'situatie',
  routes: [{ pad: '/instellingen/situatie', Pagina: lui(() => import('./MijnSituatie')) }],
}
