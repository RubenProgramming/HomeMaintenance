import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { getUitnodiging, neemUitnodigingAan } from '../api'
import { useApi } from '../hooks/useApi'
import { opsomming } from '../utils/huishouden'
import Kop from '../ui/Kop'
import { LijstLaden, LijstLeeg } from '../ui/LijstStatus'
import '../ui/HuishoudenInstelling.css'

// De link uit een uitnodiging: bij wie je komt en wat er dan met je gegevens gebeurt.
function Uitnodiging() {
  const { code } = useParams()
  const { data, traag, fout } = useApi(() => getUitnodiging(code), code)
  const [bezig, setBezig] = useState(false)
  const [mislukt, setMislukt] = useState(null)
  const wie = data && opsomming(data.members)

  async function aannemen() {
    setBezig(true)
    try {
      await neemUitnodigingAan(code)
      window.location.assign('/') // alles opnieuw ophalen: je bent nu ergens anders thuis
    } catch (err) {
      setMislukt(err.message)
      setBezig(false)
    }
  }

  return (
    <>
      <Kop titel="Uitnodiging" />
      {!data ? (
        fout
          ? <LijstLeeg role="alert" titel="Deze link werkt niet" knop={<Link to="/" className="btn">Naar Mijn huis</Link>}>{fout}</LijstLeeg>
          : traag && <LijstLaden rijen={2} />
      ) : data.mine ? (
        <LijstLeeg titel="Deze link is voor een ander" knop={<Link to="/instellingen" className="btn">Naar Instellingen</Link>}>
          Jij zit al in dit huishouden. Stuur de link door aan wie erbij komt.
        </LijstLeeg>
      ) : (
        <div className="uitnodiging">
          <p>Je kunt bij het huishouden van <strong>{wie}</strong> komen. Dan verandert er dit:</p>
          <ul>
            <li>Apparaten en onderhoud zijn van jullie samen. Heb je zelf al apparaten, dan komen die erbij.</li>
            <li>Je financiën blijven van jou. Niemand ziet er iets van, tot je een rekening, contract of inkomen deelt.</li>
            <li>Je kunt er later weer uit, bij Instellingen.</li>
          </ul>
          <button type="button" className="btn btn--primair" onClick={aannemen} disabled={bezig}>{bezig ? 'Bezig…' : 'Samen verder'}</button>
          {mislukt && <p className="formfout" role="alert">{mislukt}</p>}
        </div>
      )}
    </>
  )
}

export default Uitnodiging
