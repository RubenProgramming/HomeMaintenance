import aangifte from './aangifte/module'
import huis from './huis/module'
import inkomen from './inkomen/module'
import lasten from './lasten/module'
import lijstjes from './lijstjes/module'
import situatie from './situatie/module'
import toeslagen from './toeslagen/module'
import vermogen from './vermogen/module'

// Alle modules van de app. Een nieuwe module doet mee zodra hij hier staat (en, met een tegel op
// Mijn financiën, in tegels.js). Hoe je er een maakt staat in docs/modules.md.
//
// - naam: de naam van de map, dezelfde als in backend/modules
// - routes: { pad, Pagina, props }
// - verhuisd: oud adres → nieuw adres, voor bladwijzers en eerdere pushmeldingen
export const MODULES = [huis, inkomen, vermogen, lasten, aangifte, situatie, toeslagen, lijstjes]
