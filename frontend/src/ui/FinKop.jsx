import { useContext } from 'react'
import { Link } from 'react-router'
import { ChevronLeftIcon, EyeIcon, EyeSlashIcon, PlusIcon } from '@heroicons/react/24/outline'
import { AppContext } from './appContext'
import Kop from './Kop'
import Popmenu from './Popmenu'
import TandwielLink from './TandwielLink'
import './Financien.css'

// De kop van elke pagina bij Mijn financiën: waar je naar terug kunt, het oogje om bedragen te
// verbergen, de titel, en een plus om op deze pagina iets toe te voegen.
// Props: titel, onder, boven (op de beginpagina, zonder terug), terug: [adres, naam], toevoegen: { label, onKies },
// of { label, keuzes } (items van Popmenu) als je op deze pagina meer dan één soort kunt toevoegen
function FinKop({ titel, onder, boven, terug, toevoegen }) {
  const { verborgen, wisselVerborgen } = useContext(AppContext)
  const Oog = verborgen ? EyeSlashIcon : EyeIcon
  return (
    <>
      <div className="finkop__balk">
        {terug ? (
          <Link to={terug[0]} className="terug">
            <ChevronLeftIcon aria-hidden />
            {terug[1]}
          </Link>
        ) : (
          <span className="kop__boven eerste-hoofdletter">{boven}</span>
        )}
        <span className="finkop__knoppen">
          <button type="button" className="btn btn--stil btn--icoon" onClick={wisselVerborgen} aria-pressed={verborgen} aria-label="Bedragen verbergen" title={verborgen ? 'Bedragen tonen' : 'Bedragen verbergen'}>
            <Oog aria-hidden />
          </button>
          {!terug && <TandwielLink />}
        </span>
      </div>
      <Kop titel={titel} onder={onder}>
        {toevoegen?.keuzes && <Popmenu label={toevoegen.label} items={toevoegen.keuzes} knopIcoon={PlusIcon} klasse="btn btn--primair btn--icoon" />}
        {toevoegen?.onKies && (
          <button type="button" className="btn btn--primair btn--icoon" onClick={toevoegen.onKies} aria-label={toevoegen.label} title={toevoegen.label}>
            <PlusIcon aria-hidden />
          </button>
        )}
      </Kop>
    </>
  )
}

export default FinKop
