import { useNavigate } from 'react-router'
import { meldStraks } from '../hooks/useMelding'
import FinKop from './FinKop'
import './DetailPagina.css'

// Eén rekening, werkgever of contract op een eigen pagina.
// - terug: [adres, naam] van de lijst erboven
// - children: ({ sluit }) => inhoud. sluit() gaat terug naar de lijst, bijvoorbeeld na verwijderen;
//   sluit('X verwijderd') toont die melding op de lijst;
//   met replace, zodat de terugknop niet naar iets gaat dat er niet meer is.
function DetailPagina({ titel, terug, children }) {
  const navigate = useNavigate()
  function sluit(melding) {
    if (melding) meldStraks(melding)
    navigate(terug[0], { replace: true })
  }
  return (
    <>
      <FinKop titel={titel} terug={terug} />
      <div className="detail">{children({ sluit })}</div>
    </>
  )
}

export default DetailPagina
