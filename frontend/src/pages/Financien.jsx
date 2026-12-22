import { useContext } from 'react'
import { Link } from 'react-router'
import { BanknotesIcon, BriefcaseIcon, ChartPieIcon, DocumentCheckIcon } from '@heroicons/react/24/outline'
import { getContracten, getInkomen, getPosten, getVermogen } from '../api'
import { useApi } from '../hooks/useApi'
import { standaardJaar } from '../utils/belasting'
import { euro, loopt } from '../utils/geld'
import { zzpWinstSamen } from '../utils/loon'
import { AppContext } from '../ui/appContext'
import FinKop from '../ui/FinKop'
import FinTegel from '../ui/FinTegel'
import { LijstFout, LijstLaden } from '../ui/LijstStatus'

const VANDAAG = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })
const rond = (centen) => euro(centen, { rond: true })

// Mijn financiën: per plek een tegel met het belangrijkste cijfer. Tik om erin te gaan.
function Financien() {
  const { versie } = useContext(AppContext)
  const aangifteJaar = standaardJaar()
  const { data, traag, fout, herlaad } = useApi(
    async () => {
      const [inkomen, contracten, vermogen] = await Promise.all([getInkomen(new Date().getFullYear()), getContracten(), getVermogen()])
      // Na Vermogen: dat zet eerst de rekeningen klaar bij Aangifte
      return { inkomen, contracten, vermogen, posten: await getPosten(aangifteJaar) }
    },
    versie,
    { bewaar: 'financien' },
  )

  return (
    <>
      <FinKop titel="Mijn financiën" boven={VANDAAG.format(new Date())} />
      {data ? <Tegels {...data} jaar={aangifteJaar} /> : fout ? <LijstFout melding={fout} opnieuw={herlaad} /> : traag && <LijstLaden rijen={4} />}
    </>
  )
}

function Tegels({ inkomen, contracten, vermogen, posten, jaar }) {
  // Zonder month: de backend is nog niet bijgewerkt (de app staat bij een update soms eerder live)
  const { gross, net } = inkomen.month ?? { gross: null, net: null }
  // Alleen ZZP, geen loondienst: geen vast bedrag per maand, dus de winst van dit jaar
  const winst = zzpWinstSamen(inkomen.businesses ?? [])
  const inkomenTegel = inkomen.jobs.length
    ? [rond(net ?? gross), net === null ? 'bruto per maand' : 'netto per maand']
    : inkomen.businesses?.length
      ? [rond(winst ?? 0), `winst in ${inkomen.year}`]
      : ['Toevoegen', 'je loon of ZZP']
  const lopend = contracten.filter(loopt)
  const open = posten.filter((p) => p.status === 'expected').length
  const mist = vermogen.now.missing.length
  return (
    <>
      <div className="huistegels">
        <FinTegel
          naar="/financien/inkomen"
          icoon={BriefcaseIcon}
          kleur="#4f7d95"
          naam="Inkomen"
          cijfer={inkomenTegel[0]}
          klein={inkomenTegel[1]}
        />
        <FinTegel
          naar="/financien/vermogen"
          icoon={ChartPieIcon}
          kleur="#6b8a35"
          naam="Vermogen"
          cijfer={vermogen.accounts.length ? rond(vermogen.now.total) : 'Toevoegen'}
          klein={!vermogen.accounts.length ? 'je rekeningen' : mist ? `${mist} zonder stand` : 'na aftrek van schulden'}
          index={1}
        />
        <FinTegel
          naar="/financien/lasten"
          icoon={BanknotesIcon}
          kleur="#a8742a"
          naam="Vaste lasten"
          cijfer={lopend.length ? rond(lopend.reduce((t, c) => t + c.monthly, 0)) : 'Toevoegen'}
          klein={lopend.length ? 'per maand' : 'wat je vast betaalt'}
          index={2}
        />
        <FinTegel
          naar="/financien/aangifte"
          icoon={DocumentCheckIcon}
          kleur="#c4572f"
          naam="Aangifte"
          cijfer={posten.length === 0 ? 'Beginnen' : open ? `${open} open` : 'Compleet'}
          klein={open ? `nog nodig voor ${jaar}` : `over ${jaar}`}
          index={3}
        />
      </div>
      <Link to="/financien/box2" className="fin-later">
        Box 2 <small>Binnenkort</small>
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
