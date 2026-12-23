import { useContext } from 'react'
import { Link } from 'react-router'
import { useApi } from '../hooks/useApi'
import { TEGELS } from '../modules/tegels'
import { AppContext } from '../ui/appContext'
import FinKop from '../ui/FinKop'
import FinTegel from '../ui/FinTegel'
import Voortgang from '../ui/Voortgang'
import { LijstFout, TegelsLaden } from '../ui/LijstStatus'

const VANDAAG = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })

// Alle tegels tegelijk ophalen, daarna de tegels die op de andere wachten. Geeft: adres → gegevens.
async function haalTegels() {
  const haal = (tegels) => Promise.all(tegels.map(async (t) => [t.naar, await t.haal()]))
  const eerst = await haal(TEGELS.filter((t) => !t.naDeRest))
  const daarna = await haal(TEGELS.filter((t) => t.naDeRest))
  return Object.fromEntries([...eerst, ...daarna])
}

// Mijn financiën: per module een tegel met het belangrijkste cijfer. Tik om erin te gaan.
function Financien() {
  const { versie } = useContext(AppContext)
  const { data, traag, fout, herlaad } = useApi(haalTegels, versie, { bewaar: 'financien' })

  return (
    <>
      <FinKop titel="Mijn financiën" boven={VANDAAG.format(new Date())} />
      {data ? <Tegels gegevens={data} /> : fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <TegelsLaden />}
    </>
  )
}

function Tegels({ gegevens }) {
  return (
    <>
      <div className="huistegels">
        {TEGELS.map(({ naar, icoon, kleur, toon }, index) => {
          const { naam, cijfer, klein, voortgang } = toon(gegevens[naar])
          return (
            <FinTegel key={naar} naar={naar} icoon={icoon} kleur={kleur} naam={naam} cijfer={cijfer} klein={klein} index={index}>
              {voortgang && <Voortgang klein {...voortgang} />}
            </FinTegel>
          )
        })}
      </div>
      <Link to="/financien/box2" className="fin-later">
        Box 2 komt later
      </Link>
    </>
  )
}

export function Box2() {
  return (
    <>
      <FinKop titel="Box 2" terug={['/financien', 'Mijn financiën']} />
      <p className="gedempt-tekst">Dit komt binnenkort. Het is voor als je 5% of meer van de aandelen in een bv hebt.</p>
    </>
  )
}

export default Financien
