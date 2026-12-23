import aangifte from './aangifte/tegel'
import inkomen from './inkomen/tegel'
import lasten from './lasten/tegel'
import toeslagen from './toeslagen/tegel'
import vermogen from './vermogen/tegel'

// De tegels op Mijn financiën, in deze volgorde. Apart van index.js, zodat ze pas laden als je
// Mijn financiën opent.
//
// - haal(): de gegevens voor de tegel
// - naDeRest: pas ophalen als de andere binnen zijn
// - toon(gegevens): wat erop staat: naam, cijfer, klein, en eventueel voortgang { klaar, totaal, wat }
export const TEGELS = [inkomen, vermogen, lasten, aangifte, toeslagen]
