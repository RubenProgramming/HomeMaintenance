import { useState } from 'react'
import FormVoet from './FormVoet'
import Sheet from './Sheet'
import './Formulier.css'

// Klein formulier in een sheet: opslaan, fout tonen, sluiten. bewaar() doet het werk (fout = throw).
// knop: tekst op de opslaanknop
function KleinFormulier({ titel, bewaar, onSluit, knop = 'Opslaan', children }) {
  const [fout, setFout] = useState(null)
  const [bezig, setBezig] = useState(false)
  async function opslaan(e, sluit) {
    e.preventDefault()
    setBezig(true)
    try {
      await bewaar()
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }
  return (
    <Sheet
      titel={titel}
      onSluit={onSluit}
      voet={({ sluit }) => <FormVoet sluit={sluit} form="klein-form" knop={knop} bezig={bezig} />}
    >
      {({ sluit }) => (
        <form id="klein-form" className="velden" onSubmit={(e) => opslaan(e, sluit)}>
          {children}
          {fout && <p className="formfout" role="alert">{fout}</p>}
        </form>
      )}
    </Sheet>
  )
}

export default KleinFormulier
