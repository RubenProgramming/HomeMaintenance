import { useRef, useState } from 'react'
import FormVoet from './FormVoet'
import Sheet from './Sheet'
import './Formulier.css'

// Het ene venster voor "Weet je het zeker?". Voor alles wat niet terug te draaien is. Kan het wel
// terug (een taak, een losse boeking), verwijder dan meteen en geef "Ongedaan maken" in de melding.
// - titel: wat er weggaat, als vraag ("Document verwijderen?")
// - children: wat er verdwijnt en wat er blijft, in gewone zinnen
// - tip: optioneel, een minder definitieve manier ("Vul liever een einddatum in")
// - keuze: optioneel, een veld als er nog iets te kiezen is
// - actie(): doet het echte werk (fout = throw, die staat dan in het venster)
// - onVerwijderd(): pas als het venster dicht is, dus terug naar de lijst gaan mag hier
// - uit: knop nog niet te gebruiken (bijv. zolang er nog geladen wordt)
function VerwijderSheet({ titel, knop = 'Verwijderen', bezigTekst = 'Verwijderen…', actie, onVerwijderd, onSluit, tip, keuze, uit = false, children }) {
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState(null)
  const gelukt = useRef(false)

  async function verwijder(sluit) {
    setBezig(true)
    setFout(null)
    try {
      await actie()
      gelukt.current = true
      sluit()
    } catch (err) {
      setFout(err.message)
      setBezig(false)
    }
  }

  return (
    <Sheet
      titel={titel}
      klein
      focusVeld={false}
      onSluit={() => {
        onSluit()
        if (gelukt.current) onVerwijderd?.()
      }}
      voet={({ sluit }) => (
        <FormVoet sluit={sluit} onKnop={() => verwijder(sluit)} knop={knop} bezigTekst={bezigTekst} bezig={bezig} uit={uit} gevaar />
      )}
    >
      <div className="velden">
        <p className="verwijder__tekst">{children}</p>
        {keuze}
        {tip && <p className="verwijder__tekst gedempt-tekst">{tip}</p>}
        {fout && <p className="formfout" role="alert">{fout}</p>}
      </div>
    </Sheet>
  )
}

export default VerwijderSheet
