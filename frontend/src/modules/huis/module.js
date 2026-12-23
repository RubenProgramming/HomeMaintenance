import ApparaatDetail from './ApparaatDetail'
import MijnHuis from './MijnHuis'

// Mijn huis is het beginscherm en wordt daarom meteen geladen, niet pas als je het opent
export default {
  naam: 'huis',
  routes: [
    { pad: '/', Pagina: MijnHuis },
    { pad: '/archief', Pagina: MijnHuis, props: { archief: true } },
    { pad: '/apparaten/nieuw', Pagina: MijnHuis, props: { nieuw: true } },
    { pad: '/apparaten/:id', Pagina: ApparaatDetail },
  ],
  // Oude adressen: alles staat nu op Mijn huis
  verhuisd: { '/apparaten': '/', '/taken': '/' },
}
