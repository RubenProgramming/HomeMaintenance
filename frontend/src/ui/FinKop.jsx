import { useContext } from 'react'
import { EyeIcon, EyeSlashIcon, PlusIcon } from '@heroicons/react/24/outline'
import { AppContext } from './appContext'
import Kop from './Kop'
import Popmenu from './Popmenu'
import './Financien.css'

// De paginakop (Kop) bij Mijn financiën: met het oogje om bedragen te verbergen, en een plus om op deze pagina iets toe te voegen.
// Props: titel, onder, boven (op de beginpagina, zonder terug), terug: [adres, naam], toevoegen: { label, onKies },
// of { label, keuzes } (items van Popmenu) als je op deze pagina meer dan één soort kunt toevoegen,
// children: andere knoppen naast de titel (zie DetailPagina)
function FinKop({ titel, onder, boven, terug, toevoegen, children }) {
  const { verborgen, wisselVerborgen } = useContext(AppContext)
  const Oog = verborgen ? EyeSlashIcon : EyeIcon
  return (
    <Kop
      titel={titel}
      onder={onder}
      boven={boven}
      terug={terug}
      knoppen={
        <button type="button" className="btn btn--stil btn--icoon" onClick={wisselVerborgen} aria-pressed={verborgen} aria-label="Bedragen verbergen" title={verborgen ? 'Bedragen tonen' : 'Bedragen verbergen'}>
          <Oog aria-hidden />
        </button>
      }
    >
      {children}
      {toevoegen?.keuzes && <Popmenu label={toevoegen.label} items={toevoegen.keuzes} knopIcoon={PlusIcon} klasse="btn btn--primair btn--icoon" />}
      {toevoegen?.onKies && (
        <button type="button" className="btn btn--primair btn--icoon" onClick={toevoegen.onKies} aria-label={toevoegen.label} title={toevoegen.label}>
          <PlusIcon aria-hidden />
        </button>
      )}
    </Kop>
  )
}

export default FinKop
