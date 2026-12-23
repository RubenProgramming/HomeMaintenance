import { lui } from '../lui'

export default {
  naam: 'aangifte',
  routes: [
    { pad: '/financien/aangifte', Pagina: lui(() => import('./Belasting')) },
    { pad: '/financien/aangifte/invullen', Pagina: lui(() => import('./Invullijst')) },
  ],
  verhuisd: { '/belasting': '/financien/aangifte' },
}
