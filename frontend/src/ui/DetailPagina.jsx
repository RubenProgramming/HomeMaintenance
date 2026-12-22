import { useNavigate } from 'react-router'
import { PencilSquareIcon } from '@heroicons/react/20/solid'
import { meldStraks } from '../hooks/useMelding'
import FinKop from './FinKop'
import Popmenu from './Popmenu'
import './DetailPagina.css'

// Eén rekening, werkgever of contract op een eigen pagina.
// - terug: [adres, naam] van de lijst erboven
// - onBewerk, acties: wat je met het geheel kunt doen, in het ⋯-menu naast de titel, net als bij een
//   apparaat. Op een breed scherm staat Bewerken er als knop naast.
//   acties: ({ sluit }) => items van Popmenu
// - children: ({ sluit }) => inhoud. sluit() gaat terug naar de lijst, bijvoorbeeld na verwijderen;
//   sluit('X verwijderd') toont die melding op de lijst;
//   met replace, zodat de terugknop niet naar iets gaat dat er niet meer is.
function DetailPagina({ titel, terug, onBewerk, acties, children }) {
  const navigate = useNavigate()
  function sluit(melding) {
    if (melding) meldStraks(melding)
    navigate(terug[0], { replace: true })
  }
  const items = [onBewerk && { label: 'Bewerken', icoon: PencilSquareIcon, onKies: onBewerk }, ...(acties?.({ sluit }) ?? [])].filter(Boolean)
  return (
    <>
      <FinKop titel={titel} terug={terug}>
        {onBewerk && (
          <button type="button" className="btn alleen-breed" onClick={onBewerk}>
            <PencilSquareIcon aria-hidden />
            Bewerken
          </button>
        )}
        <Popmenu label={`Meer acties voor ${titel}`} items={items} />
      </FinKop>
      <div className="detail">{children({ sluit })}</div>
    </>
  )
}

export default DetailPagina
